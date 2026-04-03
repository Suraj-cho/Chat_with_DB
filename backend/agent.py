import os
import re
from dotenv import load_dotenv
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnablePassthrough
from langchain_community.utilities import SQLDatabase
from langchain_core.output_parsers import StrOutputParser
from langchain_groq import ChatGroq
from langchain.memory import ConversationBufferMemory

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
MODEL_NAME = "qwen/qwen3-32b"


def _get_llm(temperature: float = 0) -> ChatGroq:
    return ChatGroq(
        temperature=temperature,
        groq_api_key=GROQ_API_KEY,
        model_name=MODEL_NAME,
    )


# ✅ CLEAN SQL
def clean_sql_query(query: str) -> str:
    query = query.strip()
    query = re.sub(r"<think>.*?</think>", "", query, flags=re.DOTALL | re.IGNORECASE)
    query = re.sub(r"ground\s*truth", "", query, flags=re.IGNORECASE)
    query = re.sub(r"```sql\s*", "", query, flags=re.IGNORECASE)
    query = re.sub(r"```\s*", "", query)

    sql_keywords = ["SELECT", "INSERT", "UPDATE", "DELETE", "WITH", "CREATE", "DROP", "ALTER"]
    for keyword in sql_keywords:
        if keyword in query.upper():
            idx = query.upper().find(keyword)
            query = query[idx:]
            break

    if ";" in query:
        query = query.split(";")[0] + ";"

    return query.strip()


# ✅ NORMALISE QUESTION
def normalise_question(question: str) -> str:
    q = question
    q = re.sub(r'\bby category\b',  'by category_id',  q, flags=re.IGNORECASE)
    q = re.sub(r'\bper category\b', 'per category_id', q, flags=re.IGNORECASE)
    q = re.sub(r'\bby product\b',   'by product_id',   q, flags=re.IGNORECASE)
    q = re.sub(r'\bper product\b',  'per product_id',  q, flags=re.IGNORECASE)
    q = re.sub(r'\bby customer\b',  'by customer_id',  q, flags=re.IGNORECASE)
    q = re.sub(r'\bper customer\b', 'per customer_id', q, flags=re.IGNORECASE)
    return q


# ✅ EXTRACT FK RELATIONSHIPS FROM SCHEMA
def extract_relationships(db: SQLDatabase) -> str:
    try:
        schema = db.get_table_info()
        fk_pattern = re.findall(
            r'FOREIGN KEY\s*\(`?(\w+)`?\)\s*REFERENCES\s*`?(\w+)`?\s*\(`?(\w+)`?\)',
            schema, re.IGNORECASE
        )
        if not fk_pattern:
            return "No explicit foreign keys detected. Infer joins from column name similarity."
        lines = [f"  - {col} → {ref_table}.{ref_col}" for col, ref_table, ref_col in fk_pattern]
        return "\n".join(lines)
    except Exception:
        return "Schema relationships unavailable."


# ✅ SQL GENERATION CHAIN
def get_sql_chain(db: SQLDatabase):

    template = """
You are an expert MySQL data analyst.

Database Schema (includes PRIMARY KEYS and FOREIGN KEYS):
<SCHEMA>{schema}</SCHEMA>

Detected Foreign Key Relationships:
{relationships}

Conversation History:
{chat_history}

CRITICAL JOIN RULES:
- "by category_id"   → GROUP BY category_id FROM order_details — NO JOIN needed
- "by product_id"    → GROUP BY product_id  FROM order_details — NO JOIN needed
- "by customer_id"   → GROUP BY customer_id FROM order_details — NO JOIN needed
- "by category name" → JOIN category ON order_details.category_id = category.category_id
- "by vertical"      → JOIN category ON order_details.category_id = category.category_id
- "by product name"  → JOIN products ON order_details.product_id = products.product_id
- "by customer name" → JOIN customers ON order_details.customer_id = customers.customer_id
- When joining always use the exact ON condition from the Foreign Key Relationships above.
- Use table aliases: o=order_details, c=category/customers, p=products
- Qualify ALL columns with alias when joining: o.amount, c.category_name

SQL Guidelines:
- SUM()    → totals, sales, profit, revenue, amount
- AVG()    → averages, mean
- COUNT()  → counts, number of
- GROUP BY → per / by / each / for each
- ORDER BY DESC → highest, most, top, best
- ORDER BY ASC  → lowest, least
- LIMIT 1  → single highest / top 1

Return ONLY a valid MySQL query. No explanation. No markdown. No <think> tags.

--- EXAMPLES ---

Q: Total sales amount by category_id
SELECT category_id, SUM(amount) AS total_sales
FROM order_details
GROUP BY category_id
ORDER BY total_sales DESC;

Q: Which category_id generated the highest profit?
SELECT category_id, SUM(profit) AS total_profit
FROM order_details
GROUP BY category_id
ORDER BY total_profit DESC
LIMIT 1;

Q: Average quantity ordered per category_id
SELECT category_id, AVG(quantity) AS avg_quantity
FROM order_details
GROUP BY category_id
ORDER BY avg_quantity DESC;

Q: Total sales amount by category name
SELECT c.category_name, SUM(o.amount) AS total_sales
FROM order_details o
JOIN category c ON o.category_id = c.category_id
GROUP BY c.category_name
ORDER BY total_sales DESC;

Q: Which category name generated the highest profit?
SELECT c.category_name, SUM(o.profit) AS total_profit
FROM order_details o
JOIN category c ON o.category_id = c.category_id
GROUP BY c.category_name
ORDER BY total_profit DESC
LIMIT 1;

Q: Top 5 movies by rating
SELECT name, score AS rating
FROM movies
ORDER BY score DESC
LIMIT 5;

Q: Which vertical has the highest total sales?
SELECT c.vertical, SUM(o.amount) AS total_sales
FROM order_details o
JOIN category c ON o.category_id = c.category_id
GROUP BY c.vertical
ORDER BY total_sales DESC
LIMIT 1;

Q: Top 5 customers by total revenue
SELECT c.customer_name, SUM(o.amount) AS total_revenue
FROM order_details o
JOIN customers c ON o.customer_id = c.customer_id
GROUP BY c.customer_name
ORDER BY total_revenue DESC
LIMIT 5;

--- END EXAMPLES ---

Question: {question}
SQL Query:
"""

    prompt = ChatPromptTemplate.from_template(template)
    llm = _get_llm()

    def get_schema(_):
        return db.get_table_info()

    def get_relationships(_):
        return extract_relationships(db)

    return (
        RunnablePassthrough.assign(schema=get_schema, relationships=get_relationships)
        | prompt
        | llm
        | StrOutputParser()
    )


# ✅ FALLBACK CHAIN
def get_fallback_chain(db: SQLDatabase):
    template = """
You are an expert MySQL data analyst.

The previous SQL query failed or returned no data.

Database Schema:
<SCHEMA>{schema}</SCHEMA>

Previous failed query: {failed_query}
Error: {error}

Write a CORRECTED simpler query:
- Use ONLY columns and tables that exist in the schema above
- If JOIN failed, try without JOIN using only the base table columns
- Use correct exact column names from the schema

Return ONLY valid MySQL. No markdown. No explanation. No <think> tags.

Question: {question}
SQL Query:
"""
    prompt = ChatPromptTemplate.from_template(template)
    llm = _get_llm()

    def get_schema(_):
        return db.get_table_info()

    return (
        RunnablePassthrough.assign(schema=get_schema)
        | prompt
        | llm
        | StrOutputParser()
    )


# Global chat buffer memory
CHAT_BUFFER = {}


# ✅ MAIN FUNCTION — returns plain string with SQL + markdown table + answer
def get_response(user_query: str, db: SQLDatabase, chat_history: list, session_id: str = "default") -> str:

    if session_id not in CHAT_BUFFER:
        CHAT_BUFFER[session_id] = ConversationBufferMemory(return_messages=True)

    memory = CHAT_BUFFER[session_id]
    for msg in chat_history:
        memory.save_context(
            {"input": msg.get("question", "")},
            {"output": msg.get("response", "")}
        )

    normalised_query = normalise_question(user_query)
    sql_chain = get_sql_chain(db)

    # 🔹 STEP 1: RUN QUERY with fallback
    def run_query_with_fallback(vars):
        raw_query = vars["query"]
        cleaned_query = clean_sql_query(raw_query)

        try:
            result = db.run(cleaned_query)
            if result and str(result).strip():
                return cleaned_query, result
            error_msg = "Query returned no data"
        except Exception as e:
            error_msg = str(e)

        # 🔁 FALLBACK
        try:
            fallback_chain = get_fallback_chain(db)
            fallback_raw = fallback_chain.invoke({
                "question": normalised_query,
                "failed_query": cleaned_query,
                "error": error_msg,
            })
            fallback_query = clean_sql_query(fallback_raw)
            fallback_result = db.run(fallback_query)

            if fallback_result and str(fallback_result).strip():
                return fallback_query, fallback_result

            return fallback_query, "NO_DATA"

        except Exception as e2:
            return cleaned_query, f"Error: {error_msg} | Fallback failed: {str(e2)}"

    # 🔹 STEP 2: FORMAT RESPONSE — markdown table + SQL + plain answer
    response_template = """
You are a strict data assistant. Format results as shown below.

RULES:
- No explanation, no <think> tags
- If SQL Result = NO_DATA → return exactly: No data found.
- Always show the SQL query on one line after "SQL:"
- If result has multiple rows → show as markdown table
- End with a one-sentence plain English answer

OUTPUT FORMAT (follow exactly):

SQL:
<the sql query on one line>

| col1 | col2 |
|------|------|
| val1 | val2 |

Answer: <one sentence summary>

User Question: {question}
SQL Query: {query}
SQL Result: {result}
"""

    prompt = ChatPromptTemplate.from_template(response_template)
    llm = _get_llm()

    # 🔹 STEP 3: PROCESS
    def process(vars):
        query = vars["query"]
        final_query, result = run_query_with_fallback({
            "query": query,
            "question": normalised_query,
        })
        return {
            "question": vars["question"],
            "query": final_query,
            "result": result,
        }

    chain = (
        RunnablePassthrough.assign(query=sql_chain)
        | process
        | prompt
        | llm
        | StrOutputParser()
    )

    result = chain.invoke({
        "question": normalised_query,
        "chat_history": chat_history,
    })

    result = re.sub(r"<think>.*?</think>", "", result, flags=re.DOTALL | re.IGNORECASE)
    result = re.sub(r"ground\s*truth", "", result, flags=re.DOTALL)
    result = result.strip()

    return result