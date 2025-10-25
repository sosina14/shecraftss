const express = require('express');
const cors = require('cors');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// Create uploads directory if it doesn't exist
if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Initialize SQLite database
const db = new sqlite3.Database('posts.db');

// Create posts table
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    image_url TEXT NOT NULL,
    caption TEXT NOT NULL,
    hashtags TEXT,
    platform TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
});

// Routes

// GET /api/posts - Fetch all posts
app.get('/api/posts', (req, res) => {
  const query = `
    SELECT id, image_url, caption, hashtags, platform, user_id, user_name, created_at 
    FROM posts 
    ORDER BY created_at DESC
  `;
  
  db.all(query, [], (err, rows) => {
    if (err) {
      console.error('Database error:', err);
      return res.status(500).json({ error: 'Failed to fetch posts' });
    }
    
    // Parse hashtags from JSON string
    const posts = rows.map(row => ({
      ...row,
      hashtags: row.hashtags ? JSON.parse(row.hashtags) : []
    }));
    
    res.json(posts);
  });
});

// POST /api/posts - Create a new post
app.post('/api/posts', upload.single('image'), (req, res) => {
  try {
    const { caption, hashtags, platform, user_id, user_name } = req.body;
    
    if (!req.file) {
      return res.status(400).json({ error: 'Image is required' });
    }
    
    if (!caption || !platform || !user_id || !user_name) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    const postId = uuidv4();
    const imageUrl = `/uploads/${req.file.filename}`;
    const hashtagsArray = hashtags ? JSON.parse(hashtags) : [];
    
    const query = `
      INSERT INTO posts (id, image_url, caption, hashtags, platform, user_id, user_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    
    db.run(query, [
      postId,
      imageUrl,
      caption,
      JSON.stringify(hashtagsArray),
      platform,
      user_id,
      user_name
    ], function(err) {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({ error: 'Failed to save post' });
      }
      
      res.status(201).json({
        id: postId,
        image_url: imageUrl,
        caption,
        hashtags: hashtagsArray,
        platform,
        user_id,
        user_name,
        created_at: new Date().toISOString()
      });
    });
    
  } catch (error) {
    console.error('Server error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
    }
  }
  res.status(500).json({ error: error.message });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Backend server running on port ${PORT}`);
  console.log(`📡 API endpoints available at http://localhost:${PORT}/api`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down server...');
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err);
    } else {
      console.log('✅ Database connection closed');
    }
    process.exit(0);
  });
});
