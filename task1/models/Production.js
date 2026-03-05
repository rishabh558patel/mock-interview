const mongoose = require('mongoose');

const productionSchema = new mongoose.Schema({
  machineId: {
    type: String,
    required: true,
    trim: true,
  },
  shift: {
    type: String,
    required: true,
    enum: ['A', 'B', 'C'],
  },
  outputCount: {
    type: Number,
    required: true,
    min: 0,
  },
  timestamp: {
    type: Date,
    required: true,
  },
}, {
  timestamps: true,
});

productionSchema.index({ timestamp: 1, machineId: 1, shift: 1 });

module.exports = mongoose.model('Production', productionSchema);
