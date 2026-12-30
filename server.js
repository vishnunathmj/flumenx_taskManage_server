require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const taskRoutes = require('./routes/taskRoutes');
const aiRoutes = require('./routes/aiRoutes');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ success: true, message: 'SmartTask API is running' }));
app.use('/api/auth', authRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/ai', aiRoutes);
app.use((req, res) => res.status(404).json({ success: false, message: 'Route not found' }));

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
    await connectDB();
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`SmartTask API listening on port ${port}`));
  } catch (error) {
    console.error(`Server startup failed: ${error.message}`);
    process.exit(1);
  }
};

if (require.main === module) startServer();
module.exports = { app, startServer };
