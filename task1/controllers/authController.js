const User = require('../models/User');
const jwt = require('jsonwebtoken');
const { isDatabaseFailure } = require('../utils/dbError');

const VALID_ROLES = ['admin', 'supervisor', 'operator'];

const validateRegisterInput = (body) => {
  const errors = [];

  if (body.username === undefined || body.username === null) {
    errors.push('username is required');
  } else if (typeof body.username !== 'string') {
    errors.push('username must be a string');
  } else if (!body.username.trim()) {
    errors.push('username cannot be empty');
  } else if (body.username.trim().length < 3) {
    errors.push('username must be at least 3 characters');
  }

  if (body.password === undefined || body.password === null) {
    errors.push('password is required');
  } else if (typeof body.password !== 'string') {
    errors.push('password must be a string');
  } else if (body.password.length < 6) {
    errors.push('password must be at least 6 characters');
  }

  if (body.role === undefined || body.role === null) {
    errors.push('role is required');
  } else if (!VALID_ROLES.includes(String(body.role).toLowerCase())) {
    errors.push('role must be admin, supervisor, or operator');
  }

  return errors;
};

const validateLoginInput = (body) => {
  const errors = [];

  if (body.username === undefined || body.username === null || (typeof body.username === 'string' && !body.username.trim())) {
    errors.push('username is required');
  } else if (typeof body.username !== 'string') {
    errors.push('username must be a string');
  }

  if (body.password === undefined || body.password === null) {
    errors.push('password is required');
  } else if (typeof body.password !== 'string') {
    errors.push('password must be a string');
  }

  if (body.role === undefined || body.role === null) {
    errors.push('role is required');
  } else if (!VALID_ROLES.includes(String(body.role).toLowerCase())) {
    errors.push('role must be admin, supervisor, or operator');
  }

  return errors;
};

exports.register = async (req, res) => {
  try {
    const validationErrors = validateRegisterInput(req.body);
    if (validationErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validationErrors,
      });
    }

    const { username, password, role } = req.body;
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedRole = String(role).toLowerCase();

    const existingUser = await User.findOne({ username: normalizedUsername });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'Username already exists',
      });
    }

    const user = new User({
      username: normalizedUsername,
      password,
      role: normalizedRole,
    });

    await user.save();

    const token = jwt.sign(
      { userId: user._id, username: user.username, role: user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        id: user._id,
        username: user.username,
        role: user.role,
        token,
      },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: 'Username already exists' });
    }
    console.error('Register error:', err);
    const message = isDatabaseFailure(err) ? 'Database temporarily unavailable. Please try again later.' : 'Server error while registering user';
    return res.status(500).json({ success: false, message });
  }
};

exports.login = async (req, res) => {
  try {
    const validationErrors = validateLoginInput(req.body);
    if (validationErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validationErrors,
      });
    }

    const { username, password, role } = req.body;
    const normalizedUsername = username.trim().toLowerCase();
    const requestedRole = String(role).toLowerCase();

    const user = await User.findOne({ username: normalizedUsername }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid username or password',
      });
    }

    if (user.role !== requestedRole) {
      return res.status(403).json({
        success: false,
        message: 'Role does not match. Access denied.',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid username or password',
      });
    }

    const token = jwt.sign(
      { userId: user._id, username: user.username, role: user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        id: user._id,
        username: user.username,
        role: user.role,
        token,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    const message = isDatabaseFailure(err) ? 'Database temporarily unavailable. Please try again later.' : 'Server error while logging in';
    return res.status(500).json({ success: false, message });
  }
};
