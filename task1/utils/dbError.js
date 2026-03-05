/**
 * Detect if an error is due to MongoDB connection/network failure.
 * Mongoose and the MongoDB driver can throw different error names.
 */
function isDatabaseFailure(err) {
  if (!err) return false;
  const name = err.name || (err.constructor && err.constructor.name) || '';
  const msg = (err.message || '').toLowerCase();
  if (name === 'MongoServerSelectionError' ||
      name === 'MongoNetworkError' ||
      name === 'MongoTimeoutError' ||
      name === 'MongoError' ||
      name.startsWith('Mongo')) {
    return true;
  }
  if (/connect|econnrefused|enotfound|network|timeout|connection closed/i.test(msg)) {
    return true;
  }
  return false;
}

module.exports = { isDatabaseFailure };
