import type { NextFunction, Request, Response } from "express";
import type { ApiResponse } from "@gv/shared";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response<ApiResponse<null>>,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      error: error.message,
    });
    return;
  }

  console.error("[server] Unhandled error:", error);
  res.status(500).json({
    success: false,
    error: "Internal server error",
  });
}

export function notFoundHandler(_req: Request, res: Response<ApiResponse<null>>): void {
  res.status(404).json({
    success: false,
    error: "Route not found",
  });
}
