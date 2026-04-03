import os
import json
import re
import logging
from typing import Any

from pymongo import MongoClient
from bson import json_util
from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq
from dotenv import load_dotenv

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
MODEL_NAME = "qwen/qwen3-32b"

# ── Debug logger ─────────────────────────────────────────────────────────────
logger = logging.getLogger("nosql_agent")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("[nosql] %(levelname)s: %(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.DEBUG)


# ---------------------------------------------------------------------------
# MongoDB helper
# ---------------------------------------------------------------------------

class MongoDB:
    def __init__(self, uri: str, db_name: str) -> None:
        self.client = MongoClient(uri)
        self.db = self.client[db_name]

    def get_collections(self) -> list[str]:
        return [c for c in self.db.list_collection_names() if not c.startswith("system.")]

    def get_schema_hint(self, collection: str, sample_size: int = 2) -> list:
        return list(self.db[collection].find({}, {"_id": 0}).limit(sample_size))

    def run_find(self, collection: str, query: dict, limit: int = 50) -> list:
        return list(self.db[collection].find(query).limit(limit))

    def run_aggregate(self, collection: str, pipeline: list, limit: int = 100) -> list:
        # FIX 5: cap aggregation result size with $limit if not already present
        has_limit = any("$limit" in stage for stage in pipeline)
        if not has_limit:
            pipeline = list(pipeline) + [{"$limit": limit}]
        return list(self.db[collection].aggregate(pipeline))


# ---------------------------------------------------------------------------
# LLM
# ---------------------------------------------------------------------------

def _get_llm() -> ChatGroq:
    return ChatGroq(
        temperature=0,
        groq_api_key=GROQ_API_KEY,
        model_name=MODEL_NAME,
    )


# ---------------------------------------------------------------------------
# Intent validation
# ---------------------------------------------------------------------------

DB_INTENT_KEYWORDS = [
    "show", "list", "get", "find", "fetch", "search", "filter",
    "count", "total", "sum", "average", "avg", "group", "how many",
    "where", "with", "all", "top", "recent", "latest",
    "insert", "update", "delete", "records", "documents", "data",
    "minimum", "maximum", "min", "max", "greater", "less", "equal",
    "between", "age", "name", "city", "email", "price", "category",
    "department", "salary", "status", "date", "order", "product",
    "user", "student", "employee", "customer",
]

def _is_db_query(user_query: str, collections: list[str]) -> bool:
    q = user_query.lower()
    for col in collections:
        if col.lower() in q or col.lower().rstrip("s") in q:
            return True
    for kw in DB_INTENT_KEYWORDS:
        if kw in q:
            return True
    return False


# ---------------------------------------------------------------------------
# Keyword-based query type detection
# ---------------------------------------------------------------------------

AGGREGATE_KEYWORDS = [
    "count", "total", "sum", "average", "avg", "group", "group by",
    "per city", "per department", "per category", "per role", "per status",
    "how many", "minimum", "maximum", "min", "max", "breakdown",
]

def _detect_query_type(user_query: str) -> str:
    q = user_query.lower()
    for kw in AGGREGATE_KEYWORDS:
        if kw in q:
            return "aggregate"
    return "find"


# ---------------------------------------------------------------------------
# FIX 2: Word-boundary collection detection
# ---------------------------------------------------------------------------

def _detect_collection(user_query: str, collections: list[str]) -> tuple[str, bool]:
    """
    Use word-boundary regex matching instead of plain substring search.
    Prevents 'order' matching 'order_details' when 'orders' is also a collection.
    Returns (collection_name, was_matched).
    """
    query_lower = user_query.lower()

    # Strategy 1: exact word-boundary match (longest names first for specificity)
    for col in sorted(collections, key=len, reverse=True):
        pattern = r'\b' + re.escape(col.lower()) + r'\b'
        if re.search(pattern, query_lower):
            return col, True

    # Strategy 2: singular/plural word-boundary variants
    for col in sorted(collections, key=len, reverse=True):
        col_lower = col.lower()
        for variant in [col_lower.rstrip("s"), col_lower.rstrip("es")]:
            if variant and len(variant) > 2:
                pattern = r'\b' + re.escape(variant) + r'\b'
                if re.search(pattern, query_lower):
                    return col, True

    return collections[0], False


# ---------------------------------------------------------------------------
# FIX 3: Extract field names from sample documents
# ---------------------------------------------------------------------------

def _extract_fields(samples: list) -> list[str]:
    """Return unique field names found across all sample documents."""
    fields = set()
    for doc in samples:
        if isinstance(doc, dict):
            fields.update(doc.keys())
    return sorted(fields)


# ---------------------------------------------------------------------------
# Prompts — FIX 1: support $match+$group, FIX 3: inject field names,
#           FIX 8: instruct LLM to use only present fields
# ---------------------------------------------------------------------------

FIND_TEMPLATE = """You are a MongoDB expert.

Collection: {collection}
Available fields: {fields}
Sample documents:
{samples}

IMPORTANT: Only use fields from the Available fields list above.

Generate a MongoDB FIND filter for this request.
Return ONLY a valid JSON object (the filter dict). No explanation, no markdown, no <think> tags.

Examples:
Request: "age > 20"          -> {{"age": {{"$gt": 20}}}}
Request: "city is Mumbai"    -> {{"city": "Mumbai"}}
Request: "show all"          -> {{}}
Request: "name starts with A" -> {{"name": {{"$regex": "^A", "$options": "i"}}}}

Request: "{question}"
JSON filter:"""

AGGREGATE_TEMPLATE = """You are a MongoDB expert.

Collection: {collection}
Available fields: {fields}
Sample documents:
{samples}

IMPORTANT:
- Only use fields from the Available fields list above.
- Use $match BEFORE $group when the question filters data (e.g. "where age > 20", "in city Mumbai").
- Use $group for counting, summing, averaging.
- Use $sort after $group to order results.

Generate a MongoDB AGGREGATION PIPELINE for this request.
Return ONLY a valid JSON array (the pipeline stages). No explanation, no markdown, no <think> tags.

Examples:

Request: "count by city"
[{{"$group": {{"_id": "$city", "count": {{"$sum": 1}}}}}}, {{"$sort": {{"count": -1}}}}]

Request: "count users where age > 20 by city"
[{{"$match": {{"age": {{"$gt": 20}}}}}}, {{"$group": {{"_id": "$city", "count": {{"$sum": 1}}}}}}, {{"$sort": {{"count": -1}}}}]

Request: "average age by department"
[{{"$group": {{"_id": "$department", "avg_age": {{"$avg": "$age"}}}}}}, {{"$sort": {{"avg_age": -1}}}}]

Request: "total salary by department where status is active"
[{{"$match": {{"status": "active"}}}}, {{"$group": {{"_id": "$department", "total_salary": {{"$sum": "$salary"}}}}}}, {{"$sort": {{"total_salary": -1}}}}]

Request: "how many employees in each role"
[{{"$group": {{"_id": "$role", "count": {{"$sum": 1}}}}}}, {{"$sort": {{"count": -1}}}}]

Request: "{question}"
JSON pipeline:"""


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _extract_llm_text(ai_message) -> str:
    content = ai_message.content
    if isinstance(content, list):
        return " ".join(
            block.get("text", "") if isinstance(block, dict) else str(block)
            for block in content
        )
    return str(content)


def _strip_think_tags(text: str) -> str:
    return re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()


def _clean_llm_output(text: str) -> str:
    text = _strip_think_tags(text)
    text = re.sub(r"```(?:json)?", "", text).strip().rstrip("`")
    return text


def _parse_dict(text: str) -> dict:
    text = _clean_llm_output(text)
    try:
        return json.loads(text)
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group())
        except Exception:
            pass
    return {}


def _parse_list(text: str) -> list:
    text = _clean_llm_output(text)
    try:
        result = json.loads(text)
        if isinstance(result, list):
            return result
    except Exception:
        pass
    match = re.search(r"\[[\s\S]*\]", text)
    if match:
        try:
            result = json.loads(match.group())
            if isinstance(result, list):
                return result
        except Exception:
            pass
    return []


def _serialize_results(results: list) -> str:
    return json_util.dumps(results, indent=2)


# ---------------------------------------------------------------------------
# FIX 6: Improved summary generation with flexible field detection
# ---------------------------------------------------------------------------

def _build_summary(user_query: str, query_type: str, results: list, collection: str) -> str:
    if not results:
        return "No results found."

    if query_type == "aggregate":
        lines = []
        for row in results:
            # _id may be None, string, or nested doc
            _id_val = row.get("_id")
            if _id_val is None:
                _id_str = "All"
            elif isinstance(_id_val, dict):
                _id_str = ", ".join(f"{k}={v}" for k, v in _id_val.items())
            else:
                _id_str = str(_id_val)

            # Find the first non-_id numeric value key for the summary
            val_key = next(
                (k for k, v in row.items() if k != "_id" and isinstance(v, (int, float))),
                next((k for k in row if k != "_id"), None)
            )
            val = row.get(val_key, "") if val_key else ""

            lines.append(f"  {_id_str}: {val}")

        label = val_key if val_key else "value"
        return f"Result ({label} per group):\n" + "\n".join(lines)

    # find query
    q = user_query.lower()
    if any(k in q for k in ["show", "list", "get", "find", "fetch", "all"]):
        return f"Found {len(results)} document(s) in '{collection}'."
    return f"Found {len(results)} matching document(s)."


# ---------------------------------------------------------------------------
# Main agent function — API unchanged
# ---------------------------------------------------------------------------

def get_nosql_response(
    user_query: str,
    mongodb: MongoDB,
    chat_history: list | None = None,
    session_id: str = "default",
) -> str:

    # 1. Collections
    collections = mongodb.get_collections()
    if not collections:
        return "No collections found in the database."

    # 2. Intent check
    if not _is_db_query(user_query, collections):
        col_list = ", ".join(collections)
        return (
            f"I couldn't understand that as a database query.\n"
            f"Available collections: {col_list}\n\n"
            f"Try asking something like:\n"
            f"  • 'show all {collections[0]}'\n"
            f"  • 'count {collections[0]} by city'\n"
            f"  • '{collections[0]} where age > 20'"
        )

    # 3. Detect collection (FIX 2: word-boundary matching)
    collection_name, was_matched = _detect_collection(user_query, collections)
    if not was_matched:
        col_list = ", ".join(collections)
        return (
            f"I wasn't sure which collection you meant.\n"
            f"Available collections: {col_list}\n\n"
            f"Please mention the collection name, e.g.:\n"
            f"  • 'show all {collections[0]}'\n"
            f"  • 'count {collections[0]} by city'"
        )

    # 4. Detect query type
    query_type = _detect_query_type(user_query)

    # FIX 7: Debug logging
    logger.debug("collection=%s  query_type=%s  question=%r", collection_name, query_type, user_query)

    # 5. Sample docs + extract fields (FIX 3)
    try:
        samples = mongodb.get_schema_hint(collection_name)
    except Exception:
        samples = []

    fields = _extract_fields(samples)          # FIX 3: field list for prompt
    samples_text = json.dumps(samples, indent=2, default=str)
    fields_text = ", ".join(fields) if fields else "unknown"

    # 6. LLM generates only the query body
    template = AGGREGATE_TEMPLATE if query_type == "aggregate" else FIND_TEMPLATE
    prompt = ChatPromptTemplate.from_template(template)
    llm = _get_llm()

    try:
        formatted_prompt = prompt.invoke({
            "collection": collection_name,
            "fields": fields_text,          # FIX 3 & 8
            "samples": samples_text,
            "question": user_query,
        })
        ai_message = llm.invoke(formatted_prompt)
        raw_output = _extract_llm_text(ai_message)
    except Exception as exc:
        return f"LLM Error: {exc}"

    # 7. Parse query body
    if query_type == "aggregate":
        query = _parse_list(raw_output)

        # FIX 4: prevent empty pipeline from executing
        if not query:
            logger.warning("LLM returned empty aggregation pipeline — aborting execution")
            return (
                "Could not generate a valid aggregation pipeline for that question.\n"
                "Try rephrasing, e.g. 'count users by city' or 'average age by department'."
            )

        query_display = json.dumps(query, indent=2, default=str)
        mongo_call = f"db.{collection_name}.aggregate({query_display})"

    else:
        query = _parse_dict(raw_output)
        query_display = json.dumps(query, indent=2, default=str)
        mongo_call = f"db.{collection_name}.find({query_display})"

    # FIX 7: log generated query
    logger.debug("generated query: %s", query_display)

    # 8. Execute (FIX 5: aggregation limit applied inside run_aggregate)
    try:
        if query_type == "aggregate":
            results = mongodb.run_aggregate(collection_name, query)
        else:
            results = mongodb.run_find(collection_name, query)
    except Exception as exc:
        return f"MongoDB Error: {exc}"

    # 9. Format output
    result_text = _serialize_results(results) if results else "No documents matched."
    summary = _build_summary(user_query, query_type, results, collection_name)

    return (
        f"Generated Query:\n  {mongo_call}\n\n"
        f"Raw Results:\n{result_text}\n\n"
        f"Answer: {summary}"
    )