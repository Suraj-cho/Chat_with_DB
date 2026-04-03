from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
import uvicorn

from backend.db import init_database, get_database_overview
from backend.agent import get_response
from backend.no_sql import MongoDB, get_nosql_response

app = FastAPI(title="Chat with MySQL API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store (for single-user use; extend with Redis for multi-user)
session = {}

# Global dictionary to store MongoDB sessions
mongo_session = {}

class DBCredentials(BaseModel):
    host: str
    port: str = "3306"
    user: str
    password: str
    database: str

class ChatRequest(BaseModel):
    message: str
    chat_history: list = []

class MongoCredentials(BaseModel):
    uri: str
    db_name: str

class NoSQLChatRequest(BaseModel):
    message: str
    chat_history: list = []
    session_id: str = "default"


@app.post("/connect_db")
def connect_db(creds: DBCredentials):
    try:
        db = init_database(creds.user, creds.password, creds.host, creds.port, creds.database)
        session["db"] = db
        overview = get_database_overview(db)
        return {"status": "connected", "overview": overview}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/tables")
def get_tables():
    db = session.get("db")
    if not db:
        raise HTTPException(status_code=400, detail="Not connected to any database.")
    tables = db.get_usable_table_names()
    return {"tables": tables}


@app.post("/chat")
def chat(req: ChatRequest):
    db = session.get("db")
    if not db:
        raise HTTPException(status_code=400, detail="Not connected to any database.")
    try:
        response = get_response(req.message, db, req.chat_history)
        return {"response": response}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/connect_mongo")
def connect_mongo(creds: MongoCredentials):
    try:
        mongo = MongoDB(creds.uri, creds.db_name)
        mongo_session["mongo"] = mongo

        # FIX: remove system collections
        collections = [c for c in mongo.get_collections() if not c.startswith("system.")]

        return {"status": "connected", "collections": collections}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/mongo_chat")
def mongo_chat(req: NoSQLChatRequest):
    mongo = mongo_session.get("mongo")

    if not mongo:
        raise HTTPException(status_code=400, detail="Not connected to any MongoDB database.")

    try:
        response = get_nosql_response(
            req.message,
            mongo,
            req.chat_history,
            req.session_id
        )

        # FIX: prevent nested JSON
        if isinstance(response, dict):
            return response
        else:
            return {"response": response}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)