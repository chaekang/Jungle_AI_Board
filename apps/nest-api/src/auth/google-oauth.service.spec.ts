import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleOAuthService } from './google-oauth.service';

describe('GoogleOAuthService', () => {
  function createService(overrides: Record<string, string | undefined> = {}) {
    const values: Record<string, string | undefined> = {
      GOOGLE_OAUTH_CLIENT_ID: 'google-client-id',
      GOOGLE_OAUTH_CLIENT_SECRET: 'google-client-secret',
      GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
      GOOGLE_OAUTH_STATE_SECRET: 'state-secret',
      WEB_APP_ORIGIN: 'http://localhost:5173',
      ...overrides,
    };
    const configService = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;

    return new GoogleOAuthService(configService);
  }

  it('creates a Google authorization URL with a signed local redirect state', () => {
    const service = createService();

    const request = service.createAuthorizationRequest('/theaters/50');
    const url = new URL(request.url);

    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.pathname).toBe('/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('google-client-id');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3000/auth/google/callback',
    );
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toContain('openid');
    expect(url.searchParams.get('scope')).toContain('email');
    expect(url.searchParams.get('scope')).toContain('profile');
    expect(url.searchParams.get('state')).toBe(request.state);
    expect(service.verifyState(request.state, request.state)).toEqual({
      redirectTo: '/theaters/50',
    });
  });

  it.each(['https://other.example', '/\\other.example', '/\t/other.example'])(
    'normalizes unsafe redirect target %j before signing state',
    (target) => {
      const service = createService();
      const { state } = service.createAuthorizationRequest(target);

      expect(service.verifyState(state, state)).toEqual({
        redirectTo: '/',
      });
    },
  );

  it('rejects a tampered OAuth state', () => {
    const service = createService();
    const { state } = service.createAuthorizationRequest('/reviews');
    const tampered = `${state}x`;

    expect(() => service.verifyState(tampered, tampered)).toThrow(
      BadRequestException,
    );
  });

  it('accepts state only for the browser that initiated that login', () => {
    const service = createService();
    const { state } = service.createAuthorizationRequest('/');
    const secondRequest = service.createAuthorizationRequest('/');

    expect(() => service.verifyState(state, undefined)).toThrow(
      BadRequestException,
    );
    expect(() => service.verifyState(state, secondRequest.state)).toThrow(
      BadRequestException,
    );
  });

  it.each([
    'GOOGLE_OAUTH_CLIENT_ID',
    'GOOGLE_OAUTH_CLIENT_SECRET',
    'GOOGLE_OAUTH_REDIRECT_URI',
  ])('rejects an incomplete configuration (%s)', (key) => {
    const service = createService({ [key]: '' });

    expect(() => service.createAuthorizationRequest('/')).toThrow(
      ServiceUnavailableException,
    );
  });
});
