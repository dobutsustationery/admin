import { test as base, expect, type Page } from "@playwright/test";

/**
 * Custom fixture for authenticated tests
 *
 * This fixture creates a real user in the Firebase Auth Emulator
 * and injects valid auth state into localStorage before the page loads.
 */

type AuthFixtures = {
  authenticatedPage: Page;
  fixedEmail: string;
};

export const test = base.extend<AuthFixtures>({
  fixedEmail: ["", { option: true }],
  authenticatedPage: async ({ page, context, fixedEmail }, use) => {
    // Create a real user in Firebase Auth Emulator using Playwright's request context
    const authEmulatorUrl =
      process.env.E2E_AUTH_EMULATOR_URL || "http://localhost:9099";
    const testEmail = fixedEmail || `test-${Date.now()}@example.com`; // Unique email to avoid conflicts
    const testPassword = "testpassword123";

    let authData = null;

    for (let attempt = 1; attempt <= 5 && !authData; attempt++) {
      try {
        // Create user via Auth emulator REST API using Playwright's request
        let response = await page.request.post(
          `${authEmulatorUrl}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
          {
            ...(fixedEmail ? { timeout: 2000 } : {}),
            data: {
              email: testEmail,
              password: testPassword,
              displayName: "Test User",
              returnSecureToken: true,
            },
          },
        );

        if (
          fixedEmail &&
          response.status() === 400 &&
          (await response.json()).error?.message === "EMAIL_EXISTS"
        ) {
          response = await page.request.post(
            `${authEmulatorUrl}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
            {
              data: {
                email: testEmail,
                password: testPassword,
                returnSecureToken: true,
              },
              timeout: 2000,
            },
          );
        }
        if (fixedEmail && !response.ok())
          throw Error("Emulator sign in failed");
        if (response.ok()) {
          authData = await response.json();
          console.log(
            `✓ Created test user in Auth emulator: ${authData.email}`,
          );
          break;
        }

        console.log(
          `⚠️  Failed to create user (attempt ${attempt}/5): ${response.status()}`,
        );
      } catch (error: any) {
        if (fixedEmail) throw error;
        const message = String(error?.message || error || "");
        console.log(`⚠️  Error creating user (attempt ${attempt}/5):`, error);
        if (!message.includes("ECONNREFUSED") && !message.includes("socket")) {
          break;
        }
      }

      if (attempt < 5) {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }

    if (authData && authData.idToken) {
      // Inject real auth state into localStorage before page loads
      await context.addInitScript((authInfo) => {
        const authKey = "firebase:authUser:demo-api-key:[DEFAULT]";
        localStorage.setItem(
          authKey,
          JSON.stringify({
            uid: authInfo.localId,
            email: authInfo.email,
            emailVerified: false,
            displayName: "Test User",
            isAnonymous: false,
            photoURL: null,
            providerData: [
              {
                providerId: "password",
                uid: authInfo.localId,
                displayName: "Test User",
                email: authInfo.email,
                phoneNumber: null,
                photoURL: null,
              },
            ],
            stsTokenManager: {
              refreshToken: authInfo.refreshToken,
              accessToken: authInfo.idToken,
              expirationTime: Date.now() + 3600000, // 1 hour from now
            },
            createdAt: String(Date.now()),
            lastLoginAt: String(Date.now()),
            apiKey: "demo-api-key",
            appName: "[DEFAULT]",
          }),
        );
        console.log("✓ Auth state injected into localStorage");
      }, authData);
    } else {
      console.log("⚠️  No auth data available, test will run unauthenticated");
    }

    await use(page);
  },
});

export { expect };
