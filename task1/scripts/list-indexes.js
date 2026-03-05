require('dotenv').config();
const mongoose = require('mongoose');
const Production = require('../models/Production');

async function listIndexes() {
  await mongoose.connect(process.env.MONGODB_URI);
  const indexes = await Production.collection.getIndexes();
  console.log(JSON.stringify(indexes, null, 2));
  await mongoose.disconnect();
}

listIndexes().catch(console.error);
