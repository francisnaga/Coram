import { type Request, type Response, type NextFunction } from 'express';
import { type ZodType } from 'zod';

export interface ValidationIssue {
  field: string;
  message: string;
}

export const validateRequest =
  <T>(schema: ZodType<T>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      const firstIssue = issues[0];
      const summary = firstIssue
        ? firstIssue.field && firstIssue.field !== 'body'
          ? `${firstIssue.field}: ${firstIssue.message}`
          : firstIssue.message
        : 'Validation failed.';

      res.status(400).json({
        error: summary,
        issues,
      });
      return;
    }

    req.body = result.data;
    next();
  };
