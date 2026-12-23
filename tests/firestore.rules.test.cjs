const fs = require('node:fs');
const path = require('node:path');
const { after, before, beforeEach, describe, it } = require('mocha');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, arrayUnion, serverTimestamp } = require('firebase/firestore');

const PROJECT_ID = 'bata-gsm-online-rules-test';
const PRODUCT_PATH = 'artifacts/bata-gsm-online/public/data/products/test-product';
const SETTINGS_PATH = 'artifacts/bata-gsm-online/public/data/settings/general';
const ANALYTICS_PATH = 'artifacts/bata-gsm-online/public/data/analytics';
let testEnv;

before(async () => {
  const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { rules } });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), PRODUCT_PATH), { name: 'Test phone', price: 100, reviews: [] });
    await setDoc(doc(context.firestore(), SETTINGS_PATH), { whatsappNumber: '2348000000000' });
  });
});

after(async () => { if (testEnv) await testEnv.cleanup(); });

describe('BATA GSM Firestore security rules', () => {
  it('allows public product reads', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, PRODUCT_PATH)));
  });

  it('allows a signed-in visitor to append one valid review', async () => {
    const db = testEnv.authenticatedContext('visitor-1').firestore();
    const review = { name: 'A buyer', comment: 'Good product', rating: 5, date: new Date().toISOString() };
    await assertSucceeds(updateDoc(doc(db, PRODUCT_PATH), { reviews: arrayUnion(review) }));
  });

  it('rejects a visitor replacing or removing existing reviews', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), PRODUCT_PATH), { reviews: [{ name: 'Old', comment: 'Existing', rating: 4, date: new Date().toISOString() }] });
    });
    const db = testEnv.authenticatedContext('visitor-2').firestore();
    await assertFails(updateDoc(doc(db, PRODUCT_PATH), { reviews: [] }));
  });

  it('rejects a visitor changing product fields', async () => {
    const db = testEnv.authenticatedContext('visitor-3').firestore();
    await assertFails(updateDoc(doc(db, PRODUCT_PATH), { price: 1 }));
  });

  it('rejects an ordinary authenticated user creating products', async () => {
    const db = testEnv.authenticatedContext('visitor-4').firestore();
    await assertFails(setDoc(doc(db, 'artifacts/bata-gsm-online/public/data/products/new-product'), { name: 'Unauthorized' }));
  });

  it('allows an admin custom claim to create, update and delete products', async () => {
    const db = testEnv.authenticatedContext('admin-1', { admin: true }).firestore();
    const product = doc(db, 'artifacts/bata-gsm-online/public/data/products/admin-product');
    await assertSucceeds(setDoc(product, { name: 'Admin phone', price: 200, reviews: [] }));
    await assertSucceeds(updateDoc(product, { price: 250 }));
    await assertSucceeds(deleteDoc(product));
  });

  it('allows only admins to change settings', async () => {
    const visitorDb = testEnv.authenticatedContext('visitor-5').firestore();
    await assertFails(updateDoc(doc(visitorDb, SETTINGS_PATH), { whatsappNumber: '2348111111111' }));
    const adminDb = testEnv.authenticatedContext('admin-2', { admin: true }).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, SETTINGS_PATH), { whatsappNumber: '2348222222222' }));
  });

  it('allows the storefront analytics event types but denies reading analytics', async () => {
    const db = testEnv.authenticatedContext('visitor-6').firestore();
    await assertSucceeds(addDoc(collection(db, ANALYTICS_PATH), { event: 'product_view', data: { productId: 'test-product' }, timestamp: serverTimestamp() }));
    await assertFails(getDoc(doc(db, ANALYTICS_PATH, 'some-event')));
  });

  it('rejects unknown analytics event names', async () => {
    const db = testEnv.authenticatedContext('visitor-7').firestore();
    await assertFails(addDoc(collection(db, ANALYTICS_PATH), { event: 'admin_delete_all', data: {}, timestamp: serverTimestamp() }));
  });

  it('denies access to unlisted database paths', async () => {
    const db = testEnv.authenticatedContext('visitor-8').firestore();
    await assertFails(getDoc(doc(db, 'private/secret')));
  });
});
