export const validate = (schema) => async (req, res, next) => {
  try {
    // Validate request body, query, and params against the provided Zod schema
    const parsed = await schema.parseAsync({
      body: req.body,
      query: req.query,
      params: req.params,
    });
    
    // Hand the controller the validated body, so fields the schema does not list are dropped
    if (parsed.body !== undefined) req.body = parsed.body;
    return next();
  } catch (error) {
    // Pass validation error directly to the centralized error handler
    return next(error);
  }
};
