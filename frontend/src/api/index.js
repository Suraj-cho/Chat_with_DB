import axios from 'axios'

const api = axios.create({
  baseURL: 'http://localhost:8000',
  headers: { 'Content-Type': 'application/json' },
})

export const connectDB = (creds) => api.post('/connect_db', creds)

export const getTables = () => api.get('/tables')

export const sendChat = (message, chat_history) =>
  api.post('/chat', { message, chat_history })

// MongoDB chat API call
export const sendMongoChat = (data) =>
  api.post('/mongo_chat', {
    message: data.message,
    chat_history: data.chat_history || [],
    session_id: data.session_id || "default"
  })

export default api