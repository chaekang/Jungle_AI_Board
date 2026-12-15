import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import {
  ACCESS_TOKEN_COOKIE,
  GOOGLE_OAUTH_STATE_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from './auth-cookie.utils';
import { GoogleOAuthService } from './google-oauth.service';

describe('AuthController cookie responses', () => {
  const sessionResult = {
    accessToken: 'access.jwt',
    refreshToken: {
      value: 'session.secret',
      expiresAt: new Date(Date.now() + 60_000),
    },
    user: {
      id: '1',
      email: 'user@example.com',
      nickname: 'tester',
    },
  };

  function createResponse() {
    return {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
      redirect: jest.fn(),
      setHeader: jest.fn(),
    };
  }

  function createGoogleService(clientSecret = 'test-client-secret') {
    return new GoogleOAuthService(
      new ConfigService({
        GOOGLE_OAUTH_CLIENT_ID: 'test-client-id',
        GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
        GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
        WEB_APP_ORIGIN: 'http://localhost:5173',
      }),
    );
  }

  it('sets httpOnly auth cookies on login and returns only the user', async () => {
    const authService = {
      login: jest.fn().mockResolvedValue(sessionResult),
    };
    const controller = new AuthController(
      authService as never,
      createGoogleService(),
    );
    const response = createResponse();

    await expect(
      controller.login(
        { email: 'user@example.com', password: 'password123' },
        { ip: '127.0.0.1', headers: { 'user-agent': 'jest' } } as never,
        response as never,
      ),
    ).resolves.toEqual({ user: sessionResult.user });

    expect(response.cookie).toHaveBeenCalledWith(
      ACCESS_TOKEN_COOKIE,
      'access.jwt',
      expect.objectContaining({ httpOnly: true }),
    );
    expect(response.cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE,
      'session.secret',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('clears auth cookies on logout', async () => {
    const authService = {
      logout: jest.fn().mockResolvedValue({ revoked: true }),
    };
    const controller = new AuthController(
      authService as never,
      createGoogleService(),
    );
    const response = createResponse();

    await expect(
      controller.logout(
        {
          headers: { cookie: `${REFRESH_TOKEN_COOKIE}=session.secret` },
        } as never,
        response as never,
      ),
    ).resolves.toEqual({ ok: true });

    expect(response.clearCookie).toHaveBeenCalledWith(
      ACCESS_TOKEN_COOKIE,
      expect.any(Object),
    );
    expect(response.clearCookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE,
      expect.any(Object),
    );
  });

  it('starts a password reset request', async () => {
    const authService = {
      requestPasswordReset: jest.fn().mockResolvedValue({ ok: true }),
    };
    const controller = new AuthController(
      authService as never,
      createGoogleService(),
    );

    await expect(
      controller.requestPasswordReset({ email: 'user@example.com' }),
    ).resolves.toEqual({ ok: true });
    expect(authService.requestPasswordReset).toHaveBeenCalledWith({
      email: 'user@example.com',
    });
  });

  it('confirms a password reset request', async () => {
    const authService = {
      confirmPasswordReset: jest.fn().mockResolvedValue({ ok: true }),
    };
    const controller = new AuthController(
      authService as never,
      createGoogleService(),
    );

    await expect(
      controller.confirmPasswordReset({
        token: 'reset.secret',
        newPassword: 'newPassword123',
      }),
    ).resolves.toEqual({ ok: true });
    expect(authService.confirmPasswordReset).toHaveBeenCalledWith({
      token: 'reset.secret',
      newPassword: 'newPassword123',
    });
  });

  it('returns to the login page when Google credentials are missing', () => {
    const controller = new AuthController({} as never, createGoogleService(''));
    const response = createResponse();

    controller.startGoogleLogin('/reviews/new', response as never);

    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.redirect).toHaveBeenCalledWith(
      'http://localhost:5173/auth?oauthError=google-unconfigured&redirectTo=%2Freviews%2Fnew',
    );
  });

  it('creates a session and returns to the requested page after Google login', async () => {
    const googleService = createGoogleService();
    const profile = { email: 'user@example.com', emailVerified: true };
    const exchangeCode = jest
      .spyOn(googleService, 'exchangeCodeForProfile')
      .mockResolvedValue(profile);
    const authService = {
      loginWithGoogle: jest.fn().mockResolvedValue(sessionResult),
    };
    const controller = new AuthController(authService as never, googleService);
    const startResponse = createResponse();

    controller.startGoogleLogin('/?q=팬텀', startResponse as never);

    const [cookieName, state] = startResponse.cookie.mock.calls[0] as [
      string,
      string,
    ];
    expect(cookieName).toBe(GOOGLE_OAUTH_STATE_COOKIE);
    expect(startResponse.cookie).toHaveBeenCalledWith(
      cookieName,
      state,
      expect.objectContaining({ httpOnly: true, sameSite: 'lax' }),
    );
    expect(startResponse.redirect).toHaveBeenCalledWith(
      expect.stringContaining('https://accounts.google.com/'),
    );
    const callbackResponse = createResponse();

    await controller.finishGoogleLogin(
      'test-code',
      state,
      undefined,
      { headers: { cookie: `${cookieName}=${state}` } } as never,
      callbackResponse as never,
    );

    expect(exchangeCode).toHaveBeenCalledWith('test-code');
    expect(authService.loginWithGoogle).toHaveBeenCalledWith(
      profile,
      expect.any(Object),
    );
    expect(callbackResponse.clearCookie).toHaveBeenCalledWith(
      cookieName,
      expect.any(Object),
    );
    expect(callbackResponse.cookie).toHaveBeenCalledWith(
      ACCESS_TOKEN_COOKIE,
      'access.jwt',
      expect.objectContaining({ httpOnly: true }),
    );
    expect(callbackResponse.cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE,
      'session.secret',
      expect.objectContaining({ httpOnly: true }),
    );
    expect(callbackResponse.redirect).toHaveBeenCalledWith(
      'http://localhost:5173/?q=%ED%8C%AC%ED%85%80',
    );
  });
});
