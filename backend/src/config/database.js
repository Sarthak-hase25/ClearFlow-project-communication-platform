const mongoose = require('mongoose');

/**
 * Connects to MongoDB Atlas using the MONGODB_URI environment variable.
 * Throws and exits if the connection cannot be established — the server
 * should not silently start without a valid database connection.
 */
async function connectDB({ attempts = 3, ...connectionOptions } = {}) {
  const uri = process.env.MONGODB_URI;

  if (!uri || uri === 'your_mongodb_atlas_connection_string') {
    throw new Error(
      'MONGODB_URI is not set. Add it to your backend/.env file.\n' +
      'See backend/.env.example for the expected format.'
    );
  }

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        family: 4,
        ...connectionOptions,
      });

      console.info('MongoDB connected.');
      return conn;
    } catch (err) {
      if (attempt === attempts) {
        throw err;
      }
      console.log(`MongoDB connect attempt ${attempt} timed out, retrying in 2s...`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

module.exports = connectDB;
