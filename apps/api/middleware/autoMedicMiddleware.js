const crypto = require('crypto');
const errorAnalyzer = require('../services/errorAnalyzer.service.js');
const { supabaseAdmin } = require('../src/utils/supabaseAdmin');

const KEEP = 20;

/** Stores an error of the ServX server itself, for whoever runs ServX. */
async function logIncident(err, report) {
  try {
    const analysis = await errorAnalyzer.analyzeError(err);
    const { error } = await supabaseAdmin.from('incidents').insert([
      { ...report, diagnosis: analysis.diagnosis, suggested_fix: analysis.suggestedFix, severity: analysis.severity, cached: Boolean(analysis.cached) },
    ]);
    if (error) throw error;

    const { data: excess } = await supabaseAdmin
      .from('incidents')
      .select('id')
      .neq('method', 'DEPLOY')
      .order('timestamp', { ascending: false })
      .range(KEEP, KEEP + 30);
    if (excess?.length) await supabaseAdmin.from('incidents').delete().in('id', excess.map((row) => row.id));
  } catch (problem) {
    console.error('[Auto-Medic] The incident could not be stored:', problem.message);
  }
}

/** Answers the user at once, and looks into the error afterwards. */
const autoMedicMiddleware = async (err, req, res, next) => {
  const code = parseInt(err.code || err.statusCode || err.status || err.response?.status || 500, 10);
  const report = {
    id: `INC-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    // Without the query: event streams carry the session token in it
    path: req.originalUrl.split('?')[0],
    method: req.method,
    error_message: err.message,
    error_stack: err.stack,
    error_code: isNaN(code) ? 500 : code,
    user_id: req.user?.uid || req.user?.id || null,
  };
  if (supabaseAdmin) void logIncident(err, report);

  if (req.xhr || req.headers.accept?.includes('json')) {
    return res.status(500).json({
      success: false,
      message: 'Something went wrong on the server. It was logged as an incident.',
      incidentId: report.id,
    });
  }
  next(err);
};

module.exports = autoMedicMiddleware;
