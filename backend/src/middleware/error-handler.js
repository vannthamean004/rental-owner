export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found'
    }
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.code === 'DATABASE_UNAVAILABLE') {
    return res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database health check failed'
      }
    });
  }

  if (process.env.NODE_ENV === 'production') {
    console.error(JSON.stringify({
      level: 'error',
      message: 'Unhandled application error',
      requestId: req.requestId,
      code: error.code || 'INTERNAL_ERROR',
      timestamp: new Date().toISOString()
    }));
  }

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred'
    }
  });
}
