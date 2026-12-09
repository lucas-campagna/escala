/**
 * Browser smoke test for AC-12.
 *
 * Paste this file in the DevTools console on the GitHub Pages origin, then run:
 *   await smokeTest.runAllTests()
 *
 * If the app is not connected in this browser, pass credentials explicitly:
 *   await smokeTest.runAllTests('<deployment-id>', '<access-token>')
 *
 * The POST check deliberately sends an invalid auth action. It verifies that
 * the browser can read an Apps Script JSON POST response without rotating a
 * token or creating a request.
 */
(function exposeSmokeTest(global) {
  async function readJson(response) {
    const text = await response.text();
    try {
      const body = JSON.parse(text);
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        return body;
      }
    } catch {
      // The response body is intentionally not logged; it may contain
      // deployment details or other sensitive server output.
    }

    return {
      ok: false,
      status: response.status,
      error: 'Response was not a JSON object',
    };
  }

  function getCredentials(deploymentId, accessToken) {
    if (deploymentId && accessToken) {
      return { deployment_id: deploymentId, access_token: accessToken };
    }

    try {
      const stored = JSON.parse(
        global.localStorage.getItem('escala_credentials_v1') || 'null',
      );
      if (!deploymentId) deploymentId = stored?.deployment_id;
      if (!accessToken) accessToken = stored?.access_token;
    } catch {
      // Credentials may be supplied directly to runAllTests instead.
    }

    if (
      !deploymentId ||
      !accessToken ||
      deploymentId === 'YOUR_DEPLOYMENT_ID' ||
      accessToken === 'YOUR_ACCESS_TOKEN'
    ) {
      throw new Error(
        'Connect the app first, or call runAllTests(deploymentId, accessToken).',
      );
    }

    return { deployment_id: deploymentId, access_token: accessToken };
  }

  async function runAllTests(deploymentId, accessToken) {
    let credentials;
    try {
      credentials = getCredentials(deploymentId, accessToken);
    } catch (error) {
      console.error(error.message);
      return { getEscala: false, postJsonReadable: false };
    }

    const apiBase =
      `https://script.google.com/macros/s/${encodeURIComponent(credentials.deployment_id)}/exec`;
    const results = { getEscala: false, postJsonReadable: false };

    console.log('=== Browser smoke test for AC-12 ===');

    try {
      // No Content-Type header on GET: it would trigger an unnecessary
      // application/json CORS preflight.
      const getResponse = await fetch(
        `${apiBase}?recurso=escala&token=${encodeURIComponent(credentials.access_token)}`,
      );
      const getBody = await readJson(getResponse);
      results.getEscala =
        getResponse.ok &&
        getBody.ok === true &&
        Number.isInteger(Number(getBody.status));

      console.log(
        'GET escala:',
        results.getEscala ? '✅ readable and successful' : '❌ failed',
        results.getEscala
          ? `(${getBody.count} schedule entries)`
          : `(${getBody.error || 'unreadable response'})`,
      );
    } catch {
      console.error('GET escala: ❌ browser could not read the response');
    }

    try {
      // This is a safe validation error, not a token rotation or sheet write.
      // text/plain keeps the POST CORS-simple so Apps Script need not handle
      // an OPTIONS preflight.
      const postResponse = await fetch(apiBase, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ recurso: 'auth', acao: 'smoke-test' }),
      });
      const postBody = await readJson(postResponse);
      results.postJsonReadable =
        postResponse.ok &&
        postBody.ok === false &&
        Number(postBody.status) === 400 &&
        typeof postBody.error === 'string';

      console.log(
        'POST JSON:',
        results.postJsonReadable
          ? '✅ readable (expected validation error)'
          : '❌ failed or unexpected response',
      );
    } catch {
      console.error('POST JSON: ❌ browser could not read the response');
    }

    console.log(
      results.getEscala && results.postJsonReadable
        ? '🎉 AC-12 browser smoke test PASSED'
        : '⚠️ AC-12 browser smoke test FAILED; confirm the deployment ID, web-app access, and API deployment version.',
    );

    return results;
  }

  global.smokeTest = { runAllTests };
  console.log('Smoke test loaded. Run: await smokeTest.runAllTests()');
})(window);
