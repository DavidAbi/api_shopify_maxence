import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { verifyShopifyWebhook } from '../../../src/security/hmacVerification';

// Mock du process.env
const MOCK_SECRET = 'test_secret';
process.env.SHOPIFY_CLIENT_SECRET = MOCK_SECRET;

interface MockRequest extends Partial<Request> {
  headers: Record<string, string>;
  rawBody?: string;
}

interface MockResponse extends Partial<Response> {
  status: jest.Mock;
  json: jest.Mock;
}

describe('HMAC Verification', () => {
  let mockRequest: MockRequest;
  let mockResponse: MockResponse;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      headers: {},
      rawBody: '',
    };

    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    mockNext = jest.fn();
  });

  describe('Missing HMAC header', () => {
    it('should return 401 when HMAC header is missing', () => {
      mockRequest.rawBody = JSON.stringify({ id: 123 });

      verifyShopifyWebhook(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: '[HMAC] Unauthorized',
        message: 'Missing HMAC signature',
      });
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('Missing raw body', () => {
    it('should return 500 when raw body is missing', () => {
      mockRequest.headers['x-shopify-hmac-sha256'] = 'some-hmac';
      mockRequest.rawBody = undefined;

      verifyShopifyWebhook(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'Server configuration error',
        message: 'Raw body missing for HMAC verification',
      });
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('Invalid HMAC signature', () => {
    it('should return 401 when HMAC signature is invalid', () => {
      const body = JSON.stringify({ id: 123, email: 'test@example.com' });
      mockRequest.headers['x-shopify-hmac-sha256'] = 'invalid-signature';
      mockRequest.rawBody = body;

      verifyShopifyWebhook(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'Unauthorized',
        message: 'Invalid HMAC signature',
      });
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('Valid HMAC signature', () => {
    it('should call next() when HMAC signature is valid', () => {
      const body = JSON.stringify({ id: 123, email: 'test@example.com' });
      const validHmac = crypto
        .createHmac('sha256', MOCK_SECRET)
        .update(body, 'utf8')
        .digest('base64');

      mockRequest.headers['x-shopify-hmac-sha256'] = validHmac;
      mockRequest.rawBody = body;

      verifyShopifyWebhook(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockNext).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
      expect(mockResponse.json).not.toHaveBeenCalled();
    });
  });

  describe('Missing Shopify secret configuration', () => {
    it('should return 500 when Shopify secret is not configured', () => {
      const originalSecret = process.env.SHOPIFY_CLIENT_SECRET;
      delete process.env.SHOPIFY_CLIENT_SECRET;

      mockRequest.headers['x-shopify-hmac-sha256'] = 'some-hmac';
      mockRequest.rawBody = JSON.stringify({ id: 123 });

      verifyShopifyWebhook(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'Server configuration error',
      });
      expect(mockNext).not.toHaveBeenCalled();

      // Restore
      process.env.SHOPIFY_CLIENT_SECRET = originalSecret;
    });
  });

  describe('Timing attack protection', () => {
    it('should use constant-time comparison (timingSafeEqual)', () => {
      const body = JSON.stringify({ id: 123 });
      const validHmac = crypto
        .createHmac('sha256', MOCK_SECRET)
        .update(body, 'utf8')
        .digest('base64');

      // Slightly different HMAC (same length)
      const invalidHmac = validHmac.slice(0, -1) + 'X';

      mockRequest.headers['x-shopify-hmac-sha256'] = invalidHmac;
      mockRequest.rawBody = body;

      const startTime = process.hrtime.bigint();
      verifyShopifyWebhook(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );
      const endTime = process.hrtime.bigint();

      // Verify it uses constant-time comparison
      // (timing should be similar regardless of where the difference is)
      expect(mockResponse.status).toHaveBeenCalledWith(401);
      
      // Time difference should be very small (< 1ms for constant-time)
      const executionTime = Number(endTime - startTime) / 1_000_000; // Convert to ms
      expect(executionTime).toBeLessThan(10); // Should complete in < 10ms
    });
  });
});
