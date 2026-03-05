require('dotenv').config();
const mongoose = require('mongoose');
const Production = require('../models/Production');

const MACHINES = ['M-001', 'M-002', 'M-003', 'M-010', 'M-020'];
const SHIFTS = ['A', 'B', 'C'];

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  await Production.deleteMany({});
  const records = [];
  const startDate = new Date('2025-01-01');
  for (let day = 0; day < 45; day++) {
    const date = addDays(startDate, day);
    for (const machineId of MACHINES) {
      for (const shift of SHIFTS) {
        const timestamp = new Date(date);
        const hour = shift === 'A' ? 8 : shift === 'B' ? 14 : 22;
        timestamp.setHours(hour, randomBetween(10, 50), 0, 0);
        records.push({
          machineId,
          shift,
          outputCount: randomBetween(80, 220),
          timestamp,
        });
      }
    }
  }
  await Production.insertMany(records);
  console.log(`Inserted ${records.length} production records.`);
  console.log('Machines:', MACHINES.join(', '));
  console.log('Shifts: A, B, C');
  console.log('Date range: 2025-01-01 to ~2025-02-14');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
