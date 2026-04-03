@echo off

echo Starting Backend...
cd /d "C:\Users\shashi\Desktop\chat DB code files\backend"
start cmd /k uvicorn main:app --reload

timeout /t 3

echo Starting Frontend...gh
cd /d "C:\Users\shashi\Desktop\chat DB code files\frontend"
start cmd /k npm run dev

echo Done!
pause