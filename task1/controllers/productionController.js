const Production = require('../models/Production');
const { isDatabaseFailure } = require('../utils/dbError');

const VALID_SHIFTS = ['A', 'B', 'C'];

const validateProductionInput = (body) => {
  const errors = [];

  if (body.machineId === undefined || body.machineId === null) {
    errors.push('machineId is required');
  } else if (typeof body.machineId !== 'string') {
    errors.push('machineId must be a string');
  } else if (!body.machineId.trim()) {
    errors.push('machineId cannot be empty');
  }

  if (body.shift === undefined || body.shift === null) {
    errors.push('shift is required');
  } else if (!VALID_SHIFTS.includes(String(body.shift).toUpperCase())) {
    errors.push('shift must be A, B, or C');
  }

  if (body.outputCount === undefined || body.outputCount === null) {
    errors.push('outputCount is required');
  } else if (typeof body.outputCount !== 'number' || isNaN(body.outputCount)) {
    errors.push('outputCount must be a number');
  } else if (body.outputCount < 0) {
    errors.push('outputCount cannot be negative');
  }

  if (body.timestamp === undefined || body.timestamp === null) {
    errors.push('timestamp is required');
  } else {
    const date = new Date(body.timestamp);
    if (isNaN(date.getTime())) {
      errors.push('timestamp must be a valid date and time');
    }
  }

  return errors;
};

exports.createProduction = async (req, res) => {
  try {
    const validationErrors = validateProductionInput(req.body);
    if (validationErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validationErrors,
      });
    }

    const { machineId, shift, outputCount, timestamp } = req.body;
    const production = new Production({
      machineId: machineId.trim(),
      shift: String(shift).toUpperCase(),
      outputCount: Number(outputCount),
      timestamp: new Date(timestamp),
    });

    await production.save();

    return res.status(201).json({
      success: true,
      message: 'Production record created',
      data: {
        id: production._id,
        machineId: production.machineId,
        shift: production.shift,
        outputCount: production.outputCount,
        timestamp: production.timestamp,
      },
    });
  } catch (err) {
    console.error('Create production error:', err);
    const message = isDatabaseFailure(err) ? 'Database temporarily unavailable. Please try again later.' : 'Server error while saving production record';
    return res.status(500).json({ success: false, message });
  }
};

const parseDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
};

const MAX_QUERY_STRING_LENGTH = 100;
const MAX_DATE_STRING_LENGTH = 30;

// Simple in-memory debouncing for summary endpoint
// If the same filters are requested again within this window,
// we reuse the last computed result instead of hitting the DB.
const SUMMARY_DEBOUNCE_MS = 300;
let lastSummaryKey = null;
let lastSummaryTime = 0;
let lastSummaryResult = null;

exports.getSummary = async (req, res) => {
  try {
    // Artificial delay to simulate long-running summary API (10–15s range)
    await new Promise((resolve) => setTimeout(resolve, 15000));

    const { startDate, endDate, machineId, shift } = req.query;
    const errors = [];

    if (startDate != null && String(startDate).length > MAX_DATE_STRING_LENGTH) errors.push('startDate too long');
    if (endDate != null && String(endDate).length > MAX_DATE_STRING_LENGTH) errors.push('endDate too long');
    if (machineId != null && machineId !== '' && String(machineId).length > MAX_QUERY_STRING_LENGTH) errors.push('machineId too long');
    if (shift != null && String(shift).length > 10) errors.push('shift too long');

    const start = startDate ? parseDate(String(startDate).trim()) : null;
    const end = endDate ? parseDate(String(endDate).trim()) : null;

    if (startDate && !start) errors.push('startDate must be a valid date (e.g. 2026-01-01)');
    if (endDate && !end) errors.push('endDate must be a valid date (e.g. 2026-01-31)');
    if (start && end && start > end) errors.push('startDate must be before or equal to endDate');
    if (shift && !['A', 'B', 'C'].includes(String(shift).toUpperCase())) {
      errors.push('shift must be A, B, or C');
    }

    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: 'Invalid query parameters', errors });
    }

    // Backend-side debouncing: reuse recent result for identical filters
    const normalizedShift = shift != null && shift !== '' ? String(shift).toUpperCase() : '';
    const machineIdTrimmed = machineId != null ? String(machineId).trim() : '';
    const normalizedMachineId = machineIdTrimmed !== '' ? machineIdTrimmed.toLowerCase() : '';
    const cacheKey = JSON.stringify({
      start: start ? start.toISOString().slice(0, 10) : '',
      end: end ? end.toISOString().slice(0, 10) : '',
      machineId: normalizedMachineId,
      shift: normalizedShift,
    });
    const now = Date.now();
    if (cacheKey === lastSummaryKey && now - lastSummaryTime < SUMMARY_DEBOUNCE_MS && lastSummaryResult) {
      return res.status(200).json(lastSummaryResult);
    }

    const match = {};
    if (start != null || end != null) {
      match.timestamp = {};
      if (start != null) {
        const startOfDay = new Date(start);
        startOfDay.setUTCHours(0, 0, 0, 0);
        match.timestamp.$gte = startOfDay;
      }
      if (end != null) {
        const endOfDay = new Date(end);
        endOfDay.setUTCHours(23, 59, 59, 999);
        match.timestamp.$lte = endOfDay;
      }
    }
    if (machineIdTrimmed !== '') {
      const searchPrefix = machineIdTrimmed.slice(0, MAX_QUERY_STRING_LENGTH).toLowerCase();
      const escaped = searchPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      match.machineId = { $regex: '^' + escaped, $options: 'i' };
    }
    if (normalizedShift) match.shift = normalizedShift;

    const results = await Production.aggregate([
      { $match: Object.keys(match).length ? match : {} },
      {
        $facet: {
          total: [{ $group: { _id: null, totalProduction: { $sum: '$outputCount' }, recordCount: { $sum: 1 } } }],
          byMachine: [{ $group: { _id: '$machineId', totalOutput: { $sum: '$outputCount' }, recordCount: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { machineId: '$_id', totalOutput: 1, recordCount: 1, _id: 0 } }],
          byShift: [{ $group: { _id: '$shift', totalOutput: { $sum: '$outputCount' }, recordCount: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { shift: '$_id', totalOutput: 1, recordCount: 1, _id: 0 } }],
        },
      },
    ]);

    const totalDoc = results[0].total[0];
    const totalProduction = totalDoc ? totalDoc.totalProduction : 0;

    const responseBody = {
      success: true,
      data: {
        totalProduction,
        byMachine: results[0].byMachine,
        byShift: results[0].byShift,
        appliedFilters: {
          startDate: startDate || null,
          endDate: endDate || null,
          machineId: machineId || null,
          shift: shift || null,
        },
      },
    };

    lastSummaryKey = cacheKey;
    lastSummaryTime = Date.now();
    lastSummaryResult = responseBody;

    return res.status(200).json(responseBody);
  } catch (err) {
    console.error('Get summary error:', err);
    const message = isDatabaseFailure(err) ? 'Database temporarily unavailable. Please try again later.' : 'Server error while fetching summary';
    return res.status(500).json({ success: false, message });
  }
};
