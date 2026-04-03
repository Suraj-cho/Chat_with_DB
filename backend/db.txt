from langchain_community.utilities import SQLDatabase

#  cd "C:\Users\shashi\Desktop\chat DB code files\New folder\project"
# venv\Scripts\activate
# python -m uvicorn backend.main:app --reload
# uvicorn backend.main:app --reload
# cd "frontend"
# npm run dev
# taskkill /F /IM python.exe
from langchain_community.utilities import SQLDatabase

def init_database(user: str, password: str, host: str, port: str, database: str) -> SQLDatabase:
    try:
        db_uri = f"mysql+pymysql://{user}:{password}@{host}:{port}/{database}"
        print("DB URI:", db_uri)

        db = SQLDatabase.from_uri(db_uri)
        print("✅ Connected successfully")

        return db

    except Exception as e:
        print("❌ DB ERROR:", e)
        raise e




from sqlalchemy import text

def get_database_overview(db: SQLDatabase) -> dict:
    overview = {}
    try:
        tables = db.get_usable_table_names()
        print("Tables:", tables)   # DEBUG

        engine = db._engine

        with engine.connect() as connection:
            for table in tables:
                print("Processing table:", table)  # DEBUG

                query = text("""
                    SELECT COLUMN_NAME 
                    FROM INFORMATION_SCHEMA.COLUMNS 
                    WHERE TABLE_NAME = :table 
                    AND TABLE_SCHEMA = DATABASE();
                """)

                result = connection.execute(query, {"table": table})

                columns = [row[0] for row in result]

                print("Columns:", columns)  # DEBUG

                overview[table] = columns

        print("✅ Overview ready")  # DEBUG

    except Exception as e:
        print("❌ ERROR:", e)
        overview["error"] = str(e)

    return overview