/**
 * Browser Smoke Test for AC-12
 * Run this in the browser console on the deployed GitHub Pages site
 * to verify direct API connectivity to Apps Script.
 */

// Test configuration - replace with actual deployment ID and token
const DEPLOYMENT_ID = 'YOUR_DEPLOYMENT_ID';
const ACCESS_TOKEN = 'YOUR_ACCESS_TOKEN';
const API_BASE = `https://script.google.com/macros/s/${DEPLOYMENT_ID}/exec`;

async function testGetEscala() {
  console.log('Testing GET escala...');
  const url = `${API_BASE}?recurso=escala&token=${ACCESS_TOKEN}`;
  const response = await fetch(url);
  const data = await response.json();
  console.log('Response:', data);
  
  if (data.ok) {
    console.log('✅ GET escala succeeded');
    console.log('Role:', data.suporte ? 'support' : 'member');
    console.log('Member:', data.membro);
    console.log('Schedule items:', data.count);
    return true;
  } else {
    console.error('❌ GET escala failed:', data.error);
    return false;
  }
}

async function testRotateToken() {
  console.log('Testing token rotation...');
  const url = API_BASE;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recurso: 'auth',
      acao: 'rotate',
      token: ACCESS_TOKEN,
    }),
  });
  const data = await response.json();
  console.log('Response:', data);
  
  if (data.ok && data.access_token) {
    console.log('✅ Token rotation succeeded');
    console.log('New token:', data.access_token.substring(0, 20) + '...');
    console.log('Rotated:', data.rotated);
    return data.access_token;
  } else {
    console.error('❌ Token rotation failed:', data.error);
    return null;
  }
}

async function testCreatePedido() {
  console.log('Testing POST pedido...');
  const url = API_BASE;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recurso: 'pedido',
      Data: '2027-01-15',
      Requerente: 'Test User',
      Evento: 'Test Event',
      Recorrência: 'única',
      Tamanho: 5,
      token: ACCESS_TOKEN,
    }),
  });
  const data = await response.json();
  console.log('Response:', data);
  
  if (data.ok) {
    console.log('✅ Create pedido succeeded');
    return data.item?.row;
  } else {
    console.error('❌ Create pedido failed:', data.error);
    return null;
  }
}

async function testCreateMovimentacao() {
  console.log('Testing POST movimentacao...');
  const url = API_BASE;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recurso: 'movimentacao',
      token: ACCESS_TOKEN,
      Nome: 'Test User',
      Origem: 'Culto Dominical Matutino:2027-01-03',
      Destino: 'Culto Dominical Matutino:2027-01-10',
    }),
  });
  const data = await response.json();
  console.log('Response:', data);
  
  if (data.ok) {
    console.log('✅ Create movimentacao succeeded');
    return data.item?.row;
  } else {
    console.error('❌ Create movimentacao failed:', data.error);
    return null;
  }
}

async function runAllTests() {
  console.log('=== Browser Smoke Test for AC-12 ===');
  console.log('Deployment ID:', DEPLOYMENT_ID);
  console.log('API Base:', API_BASE);
  console.log('');
  
  const results = {
    getEscala: false,
    rotateToken: false,
    createPedido: false,
    createMovimentacao: false,
  };
  
  try {
    results.getEscala = await testGetEscala();
    console.log('');
    
    const newToken = await testRotateToken();
    results.rotateToken = !!newToken;
    console.log('');
    
    // Note: createPedido/movimentacao require appropriate roles
    // Uncomment to test if you have the right role
    // const pedidoRow = await testCreatePedido();
    // results.createPedido = !!pedidoRow;
    // console.log('');
    
    // const movRow = await testCreateMovimentacao();
    // results.createMovimentacao = !!movRow;
    
  } catch (error) {
    console.error('Test error:', error);
  }
  
  console.log('');
  console.log('=== Summary ===');
  console.log('GET escala:', results.getEscala ? '✅ PASS' : '❌ FAIL');
  console.log('Token rotation:', results.rotateToken ? '✅ PASS' : '❌ FAIL');
  console.log('Create pedido: SKIPPED (requires support role)');
  console.log('Create movimentacao: SKIPPED (requires member role)');
  
  if (results.getEscala && results.rotateToken) {
    console.log('');
    console.log('🎉 AC-12 browser smoke test PASSED');
    console.log('Direct browser-to-Apps Script integration works!');
  } else {
    console.log('');
    console.log('⚠️ AC-12 browser smoke test FAILED');
    console.log('Check CORS, deployment ID, and token validity');
  }
  
  return results;
}

// Auto-run if in browser
if (typeof window !== 'undefined') {
  // Expose for manual running
  window.smokeTest = { runAllTests, testGetEscala, testRotateToken };
  console.log('Smoke test loaded. Run smokeTest.runAllTests() in console.');
}