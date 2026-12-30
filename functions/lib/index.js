"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.flutterwaveWebhookV4 = exports.onVendorApplicationWritten = exports.processScheduledNotificationJobs = exports.onPromotionWritten = exports.onProductUpdated = exports.onServiceCreated = exports.onProductCreated = exports.onMessageCreated = exports.onCartWritten = exports.onBookingWritten = exports.onOrderWritten = exports.onNotificationCreated = void 0;
/**
 * YardPlug Cloud Functions v2 — Notification & User Engagement Engine
 *
 * Deploy separately from the Vite frontend after configuring Firebase CLI:
 *   cd functions && npm install && npm run build && firebase deploy --only functions
 *
 * Optional email environment secrets (configure via `firebase functions:secrets:set`):
 *   - EMAIL_API_KEY   (e.g. Resend API key)
 *   - EMAIL_FROM      (e.g. "YardPlug <notifications@yardplug.ng>")
 */
const crypto = __importStar(require("crypto"));
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const firestore_2 = require("firebase-functions/v2/firestore");
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const v2_1 = require("firebase-functions/v2");
const FIRESTORE_DATABASE_ID = 'ai-studio-59e21106-d042-4981-a7d4-a25c2d9cae24';
const BLUE_TICK_FEE_NGN = 1000;
const FLUTTERWAVE_SECRET_KEY = (0, params_1.defineSecret)('FLUTTERWAVE_SECRET_KEY');
const FLUTTERWAVE_WEBHOOK_HASH = (0, params_1.defineSecret)('FLUTTERWAVE_WEBHOOK_HASH');
admin.initializeApp();
const db = (0, firestore_1.getFirestore)(admin.app(), FIRESTORE_DATABASE_ID);
const messaging = admin.messaging();
const DEFAULT_PREFS = {
    userId: '',
    channels: { inApp: true, push: true, email: false },
    categories: {
        orders: true,
        bookings: true,
        messages: true,
        updates: true,
        promotions: true,
    },
    quietHours: { enabled: false, startHour: 22, endHour: 7 },
    marketingEnabled: true,
    abandonedCartEnabled: true,
};
function makeSafeId(prefix, seed) {
    const hash = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 28);
    return `${prefix}_${hash}`;
}
function getWatHour(date = new Date()) {
    return (date.getUTCHours() + 1) % 24;
}
function isWithinQuietHours(qh, now = new Date()) {
    if (!qh?.enabled)
        return false;
    const hour = getWatHour(now);
    if (qh.startHour === qh.endHour)
        return false;
    if (qh.startHour < qh.endHour) {
        return hour >= qh.startHour && hour < qh.endHour;
    }
    return hour >= qh.startHour || hour < qh.endHour;
}
async function getUserPrefs(userId) {
    const snap = await db.collection('notificationPreferences').doc(userId).get();
    if (!snap.exists) {
        return { ...DEFAULT_PREFS, userId };
    }
    const data = snap.data();
    return {
        userId,
        channels: { ...DEFAULT_PREFS.channels, ...(data.channels || {}) },
        categories: { ...DEFAULT_PREFS.categories, ...(data.categories || {}) },
        quietHours: { ...DEFAULT_PREFS.quietHours, ...(data.quietHours || {}) },
        marketingEnabled: data.marketingEnabled ?? DEFAULT_PREFS.marketingEnabled,
        abandonedCartEnabled: data.abandonedCartEnabled ?? DEFAULT_PREFS.abandonedCartEnabled,
    };
}
async function writeDeliveryLog(params) {
    const logRef = db.collection('notificationDeliveryLogs').doc();
    await logRef.set({
        id: logRef.id,
        notificationId: params.notificationId,
        userId: params.userId,
        channel: params.channel,
        status: params.status,
        providerResponse: (params.providerResponse || '').slice(0, 300),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}
async function deliverOptionalEmail(params) {
    const apiKey = process.env.EMAIL_API_KEY;
    const from = process.env.EMAIL_FROM || 'YardPlug <notifications@yardplug.ng>';
    if (!apiKey) {
        await writeDeliveryLog({
            notificationId: params.notificationId,
            userId: params.userId,
            channel: 'email',
            status: 'skipped',
            providerResponse: 'EMAIL_API_KEY not configured',
        });
        return;
    }
    const userSnap = await db.collection('users').doc(params.userId).get();
    const toEmail = userSnap.data()?.email;
    if (!toEmail) {
        await writeDeliveryLog({
            notificationId: params.notificationId,
            userId: params.userId,
            channel: 'email',
            status: 'skipped',
            providerResponse: 'User has no email address',
        });
        return;
    }
    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from,
                to: [toEmail],
                subject: params.title,
                text: params.actionUrl ? `${params.body}\n\nOpen in YardPlug: ${params.actionUrl}` : params.body,
            }),
        });
        await writeDeliveryLog({
            notificationId: params.notificationId,
            userId: params.userId,
            channel: 'email',
            status: res.ok ? 'sent' : 'failed',
            providerResponse: `HTTP ${res.status}`,
        });
    }
    catch (err) {
        await writeDeliveryLog({
            notificationId: params.notificationId,
            userId: params.userId,
            channel: 'email',
            status: 'failed',
            providerResponse: err instanceof Error ? err.message : 'Email send error',
        });
    }
}
async function acquirePushLock(notificationId) {
    try {
        await db.collection('notificationPushLocks').doc(notificationId).create({
            id: notificationId,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return true;
    }
    catch (err) {
        const code = err?.code;
        if (code === 6 || code === 'already-exists') {
            return false;
        }
        throw err;
    }
}
async function deliverFcmToUser(params) {
    const tokenSnap = await db
        .collection('deviceTokens')
        .where('userId', '==', params.userId)
        .where('isActive', '==', true)
        .get();
    if (tokenSnap.empty) {
        await writeDeliveryLog({
            notificationId: params.notificationId,
            userId: params.userId,
            channel: 'push',
            status: 'skipped',
            providerResponse: 'No active device tokens',
        });
        return;
    }
    const tokenDocsByToken = new Map();
    for (const docSnap of tokenSnap.docs) {
        const tok = String(docSnap.data().token || '').trim();
        if (!tok)
            continue;
        const list = tokenDocsByToken.get(tok) || [];
        list.push(docSnap);
        tokenDocsByToken.set(tok, list);
    }
    const tokens = Array.from(tokenDocsByToken.keys());
    if (tokens.length === 0) {
        await writeDeliveryLog({
            notificationId: params.notificationId,
            userId: params.userId,
            channel: 'push',
            status: 'skipped',
            providerResponse: 'No valid active device tokens',
        });
        return;
    }
    const safeActionUrl = params.actionUrl && params.actionUrl.startsWith('/') ? params.actionUrl : '/notifications';
    // Data-only payload + high-urgency webpush ensures firebase-messaging-sw.js
    // onBackgroundMessage handles rich icon/badge/tag display and actionUrl deep-linking.
    const response = await messaging.sendEachForMulticast({
        tokens,
        data: {
            notificationId: params.notificationId,
            type: params.type,
            category: params.category,
            title: params.title.slice(0, 120),
            body: params.body.slice(0, 300),
            actionUrl: safeActionUrl.slice(0, 240),
        },
        webpush: {
            headers: {
                Urgency: 'high',
                TTL: '86400',
            },
        },
    });
    const staleUpdates = [];
    response.responses.forEach((resp, idx) => {
        const tok = tokens[idx];
        const matchingDocs = tokenDocsByToken.get(tok) || [];
        if (resp.error) {
            const code = resp.error.code;
            if (code === 'messaging/registration-token-not-registered' ||
                code === 'messaging/invalid-registration-token') {
                for (const docSnap of matchingDocs) {
                    staleUpdates.push(docSnap.ref.update({
                        isActive: false,
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    }));
                }
            }
        }
    });
    await Promise.all(staleUpdates);
    await writeDeliveryLog({
        notificationId: params.notificationId,
        userId: params.userId,
        channel: 'push',
        status: response.successCount > 0 ? 'sent' : 'failed',
        providerResponse: `success=${response.successCount}, failure=${response.failureCount}`,
    });
}
async function createIdempotentNotification(params) {
    if (!params.userId || params.userId === 'guest' || params.userId === 'guest_buyer') {
        return null;
    }
    const prefs = await getUserPrefs(params.userId);
    if (params.isMarketing && !prefs.marketingEnabled) {
        return null;
    }
    if (!prefs.categories[params.category]) {
        return null;
    }
    const notifId = makeSafeId('notif', `${params.userId}:${params.sourceEventId}`);
    const ref = db.collection('notifications').doc(notifId);
    const existing = await ref.get();
    if (existing.exists) {
        return notifId; // Idempotent: do not duplicate
    }
    const expiresAt = admin.firestore.Timestamp.fromMillis(Date.now() + 90 * 24 * 60 * 60 * 1000);
    await ref.set({
        id: notifId,
        userId: params.userId,
        type: params.type,
        category: params.category,
        title: params.title.slice(0, 120),
        body: params.body.slice(0, 300),
        actionUrl: (params.actionUrl || '/notifications').slice(0, 240),
        sourceEventId: params.sourceEventId.slice(0, 160),
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        expiresAt,
    });
    await writeDeliveryLog({
        notificationId: notifId,
        userId: params.userId,
        channel: 'in_app',
        status: prefs.channels.inApp ? 'sent' : 'skipped',
        providerResponse: prefs.channels.inApp ? 'Stored in notifications collection' : 'Disabled in preferences',
    });
    const quietNow = !params.bypassQuietHours && isWithinQuietHours(prefs.quietHours);
    if (prefs.channels.push && !quietNow) {
        const locked = await acquirePushLock(notifId);
        if (locked) {
            await deliverFcmToUser({
                notificationId: notifId,
                userId: params.userId,
                title: params.title,
                body: params.body,
                actionUrl: params.actionUrl,
                type: params.type,
                category: params.category,
            });
        }
    }
    else {
        await writeDeliveryLog({
            notificationId: notifId,
            userId: params.userId,
            channel: 'push',
            status: 'skipped',
            providerResponse: quietNow ? 'Deferred/skipped due to quiet hours' : 'Push disabled by user',
        });
    }
    if (params.sendEmail && prefs.channels.email && !quietNow) {
        await deliverOptionalEmail({
            notificationId: notifId,
            userId: params.userId,
            title: params.title,
            body: params.body,
            actionUrl: params.actionUrl,
        });
    }
    return notifId;
}
// ---- 0. Direct Client-Created Notification Push Dispatcher ----
exports.onNotificationCreated = (0, firestore_2.onDocumentCreated)({ document: 'notifications/{notificationId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const data = event.data?.data();
    if (!data)
        return;
    const notificationId = event.params.notificationId;
    const userId = String(data.userId || '');
    if (!userId || userId === 'guest' || userId === 'guest_buyer')
        return;
    const category = data.category || 'updates';
    const type = String(data.type || 'general');
    const title = String(data.title || 'YardPlug');
    const body = String(data.body || '');
    const actionUrl = data.actionUrl ? String(data.actionUrl) : '/notifications';
    const prefs = await getUserPrefs(userId);
    if (category === 'promotions' && !prefs.marketingEnabled)
        return;
    if (prefs.categories[category] === false)
        return;
    if (!prefs.channels.push)
        return;
    const isUrgent = type === 'system_test' ||
        category === 'orders' ||
        category === 'bookings' ||
        category === 'messages';
    const quietNow = !isUrgent && isWithinQuietHours(prefs.quietHours);
    if (quietNow)
        return;
    const locked = await acquirePushLock(notificationId);
    if (!locked)
        return; // Already pushed by createIdempotentNotification
    await deliverFcmToUser({
        notificationId,
        userId,
        title,
        body,
        actionUrl,
        type,
        category,
    });
});
async function cancelPendingJobs(userId, typePrefix, referenceId) {
    let q = db
        .collection('notificationJobs')
        .where('userId', '==', userId)
        .where('status', '==', 'pending');
    if (referenceId) {
        q = q.where('referenceId', '==', referenceId);
    }
    const snap = await q.get();
    const batch = db.batch();
    let count = 0;
    for (const docSnap of snap.docs) {
        const t = String(docSnap.data().type || '');
        if (t.startsWith(typePrefix)) {
            batch.update(docSnap.ref, { status: 'cancelled' });
            count++;
        }
    }
    if (count > 0)
        await batch.commit();
}
// ---- 1. Orders Trigger ----
exports.onOrderWritten = (0, firestore_2.onDocumentWritten)({ document: 'orders/{orderId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const after = event.data?.after.data();
    const before = event.data?.before.data();
    if (!after)
        return;
    const orderId = event.params.orderId;
    const shortId = orderId.slice(-6).toUpperCase();
    // New order created
    if (!before) {
        await cancelPendingJobs(after.buyerUid, 'abandoned_cart');
        await createIdempotentNotification({
            userId: after.vendorUid,
            type: 'new_order_received',
            category: 'orders',
            title: `New order #${shortId}`,
            body: `${after.customerName} placed an order (${after.itemsCount} item${after.itemsCount === 1 ? '' : 's'}) at ${after.storeName}.`,
            actionUrl: '/sell',
            sourceEventId: `order_created_${orderId}`,
            bypassQuietHours: true,
            sendEmail: true,
        });
        return;
    }
    // Trusted payment verification ONLY when paymentStatus transitions to 'verified'
    if (before.paymentStatus !== 'verified' && after.paymentStatus === 'verified') {
        await createIdempotentNotification({
            userId: after.buyerUid,
            type: 'payment_verified',
            category: 'orders',
            title: `Payment verified for #${shortId}`,
            body: `Your payment to ${after.storeName} has been confirmed.`,
            actionUrl: '/orders',
            sourceEventId: `order_paid_${orderId}`,
            bypassQuietHours: true,
            sendEmail: true,
        });
        await createIdempotentNotification({
            userId: after.vendorUid,
            type: 'payment_verified_seller',
            category: 'orders',
            title: `Payment confirmed for #${shortId}`,
            body: `Buyer payment for ${after.customerName} is verified. You can prepare the order.`,
            actionUrl: '/sell',
            sourceEventId: `order_paid_seller_${orderId}`,
            bypassQuietHours: true,
        });
    }
    // Status transitions
    if (before.status !== after.status) {
        const labels = {
            accepted: {
                title: `Order #${shortId} accepted`,
                body: `${after.storeName} accepted your order and will prepare it soon.`,
            },
            preparing: {
                title: `Order #${shortId} is being prepared`,
                body: `${after.storeName} is packing your items.`,
            },
            ready: {
                title: `Order #${shortId} is ready for pickup`,
                body: `Head to ${after.storeName} to pick up your order.`,
            },
            dispatched: {
                title: `Order #${shortId} has been dispatched`,
                body: `Your order from ${after.storeName} is on its way.`,
            },
            completed: {
                title: `Order #${shortId} delivered`,
                body: `Thanks for shopping with ${after.storeName}. Leave a review when ready.`,
            },
            cancelled: {
                title: `Order #${shortId} cancelled`,
                body: `Order #${shortId} from ${after.storeName} was cancelled.`,
            },
            rejected: {
                title: `Order #${shortId} could not be accepted`,
                body: `${after.storeName} declined order #${shortId}.`,
            },
        };
        const copy = labels[after.status];
        if (copy) {
            await createIdempotentNotification({
                userId: after.buyerUid,
                type: `order_${after.status}`,
                category: 'orders',
                title: copy.title,
                body: copy.body,
                actionUrl: '/orders',
                sourceEventId: `order_status_${orderId}_${after.status}`,
                bypassQuietHours: true,
                sendEmail: ['accepted', 'dispatched', 'cancelled', 'rejected'].includes(after.status),
            });
        }
        if (after.status === 'cancelled') {
            await createIdempotentNotification({
                userId: after.vendorUid,
                type: 'order_cancelled_seller',
                category: 'orders',
                title: `Buyer cancelled #${shortId}`,
                body: `${after.customerName} cancelled order #${shortId}.`,
                actionUrl: '/sell',
                sourceEventId: `order_cancelled_seller_${orderId}`,
                bypassQuietHours: true,
            });
        }
    }
});
// ---- 2. Bookings Trigger ----
exports.onBookingWritten = (0, firestore_2.onDocumentWritten)({ document: 'bookings/{bookingId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const after = event.data?.after.data();
    const before = event.data?.before.data();
    if (!after)
        return;
    const bookingId = event.params.bookingId;
    if (!before) {
        await createIdempotentNotification({
            userId: after.vendorUid,
            type: 'new_booking_request',
            category: 'bookings',
            title: 'New booking request',
            body: `${after.customerName} requested ${after.serviceTitle} (${after.appointmentSlot}).`,
            actionUrl: '/sell',
            sourceEventId: `booking_created_${bookingId}`,
            bypassQuietHours: true,
            sendEmail: true,
        });
        return;
    }
    if (before.status !== after.status) {
        if (after.status === 'cancelled' || after.status === 'rejected') {
            await cancelPendingJobs(after.buyerUid, 'booking_reminder', bookingId);
        }
        if (after.status === 'confirmed') {
            // Schedule 24h & 1h reminder jobs if appointmentSlot parses as a future ISO date
            const parsedMs = Date.parse(after.appointmentSlot);
            if (!Number.isNaN(parsedMs)) {
                const offsets = [
                    { label: 'booking_reminder_24h', ms: 24 * 60 * 60 * 1000 },
                    { label: 'booking_reminder_1h', ms: 60 * 60 * 1000 },
                ];
                for (const offset of offsets) {
                    const targetMs = parsedMs - offset.ms;
                    if (targetMs > Date.now()) {
                        const jobId = makeSafeId('job', `${bookingId}:${offset.label}`);
                        await db.collection('notificationJobs').doc(jobId).set({
                            id: jobId,
                            userId: after.buyerUid,
                            type: offset.label,
                            referenceId: bookingId,
                            scheduledAt: admin.firestore.Timestamp.fromMillis(targetMs),
                            status: 'pending',
                            attempts: 0,
                            createdAt: admin.firestore.FieldValue.serverTimestamp(),
                        });
                    }
                }
            }
        }
        const msgMap = {
            confirmed: `${after.providerName} confirmed your ${after.serviceTitle} booking for ${after.appointmentSlot}.`,
            rescheduled: `${after.providerName} rescheduled ${after.serviceTitle}. Check your updated slot.`,
            completed: `${after.serviceTitle} with ${after.providerName} is complete. Leave a review!`,
            cancelled: `Your booking for ${after.serviceTitle} was cancelled.`,
            rejected: `${after.providerName} could not accept your ${after.serviceTitle} request.`,
        };
        if (msgMap[after.status]) {
            await createIdempotentNotification({
                userId: after.buyerUid,
                type: `booking_${after.status}`,
                category: 'bookings',
                title: `Booking ${after.status}`,
                body: msgMap[after.status],
                actionUrl: '/bookings',
                sourceEventId: `booking_status_${bookingId}_${after.status}`,
                bypassQuietHours: true,
                sendEmail: ['confirmed', 'rescheduled', 'cancelled', 'rejected'].includes(after.status),
            });
        }
    }
});
// ---- 3. Abandoned Cart Snapshots Trigger ----
exports.onCartWritten = (0, firestore_2.onDocumentWritten)({ document: 'carts/{userId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const after = event.data?.after.data();
    const userId = event.params.userId;
    if (!after || after.status === 'cleared' || after.status === 'completed' || after.itemsCount <= 0) {
        await cancelPendingJobs(userId, 'abandoned_cart');
        return;
    }
    const prefs = await getUserPrefs(userId);
    if (!prefs.abandonedCartEnabled || !prefs.marketingEnabled) {
        await cancelPendingJobs(userId, 'abandoned_cart');
        return;
    }
    await cancelPendingJobs(userId, 'abandoned_cart');
    const delays = [
        { type: 'abandoned_cart_1h', ms: 60 * 60 * 1000 },
        { type: 'abandoned_cart_24h', ms: 24 * 60 * 60 * 1000 },
        { type: 'abandoned_cart_72h', ms: 72 * 60 * 60 * 1000 },
    ];
    const now = Date.now();
    const batch = db.batch();
    for (const d of delays) {
        const jobId = makeSafeId('job', `${userId}:${d.type}:${now}`);
        batch.set(db.collection('notificationJobs').doc(jobId), {
            id: jobId,
            userId,
            type: d.type,
            referenceId: after.storeId || userId,
            scheduledAt: admin.firestore.Timestamp.fromMillis(now + d.ms),
            status: 'pending',
            attempts: 0,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
    await batch.commit();
});
// ---- 4. Buyer <-> Seller Messages Trigger ----
exports.onMessageCreated = (0, firestore_2.onDocumentCreated)({ document: 'conversations/{conversationId}/messages/{messageId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const msg = event.data?.data();
    if (!msg)
        return;
    const { conversationId, messageId } = event.params;
    const convSnap = await db.collection('conversations').doc(conversationId).get();
    if (!convSnap.exists)
        return;
    const conv = convSnap.data();
    // Verify sender membership
    if (msg.senderUid !== conv.buyerUid && msg.senderUid !== conv.vendorUid) {
        v2_1.logger.warn('Ignoring message from non-member', { conversationId, messageId, senderUid: msg.senderUid });
        return;
    }
    const recipientUid = msg.senderUid === conv.buyerUid ? conv.vendorUid : conv.buyerUid;
    await createIdempotentNotification({
        userId: recipientUid,
        type: 'new_message',
        category: 'messages',
        title: `Message from ${msg.senderName}`,
        body: String(msg.text || '').slice(0, 140),
        actionUrl: `/messages/${conversationId}`,
        sourceEventId: `msg_${conversationId}_${messageId}`,
    });
});
// ---- 5. Followed Stores & Favourite Category Alerts ----
exports.onProductCreated = (0, firestore_2.onDocumentCreated)({ document: 'products/{productId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const product = event.data?.data();
    if (!product || product.status !== 'active')
        return;
    const productId = event.params.productId;
    const [storeFollowers, catFollowers] = await Promise.all([
        db.collection('userInterests').where('favouriteStores', 'array-contains', product.storeId).limit(200).get(),
        db.collection('userInterests').where('favouriteProductCategories', 'array-contains', product.category).limit(200).get(),
    ]);
    const targetUids = new Set();
    storeFollowers.docs.forEach((d) => targetUids.add(d.id));
    catFollowers.docs.forEach((d) => targetUids.add(d.id));
    targetUids.delete(product.ownerUid);
    const tasks = [];
    for (const uid of targetUids) {
        tasks.push(createIdempotentNotification({
            userId: uid,
            type: 'new_product_alert',
            category: 'updates',
            title: `New from ${product.vendorName}`,
            body: `${product.title} is now available in ${product.location}.`,
            actionUrl: `/products/${productId}`,
            sourceEventId: `new_prod_${productId}`,
            isMarketing: true,
        }));
    }
    await Promise.all(tasks);
});
exports.onServiceCreated = (0, firestore_2.onDocumentCreated)({ document: 'services/{serviceId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const service = event.data?.data();
    if (!service || service.status !== 'active')
        return;
    const serviceId = event.params.serviceId;
    const [storeFollowers, catFollowers] = await Promise.all([
        db.collection('userInterests').where('favouriteStores', 'array-contains', service.storeId).limit(200).get(),
        db.collection('userInterests').where('favouriteServiceCategories', 'array-contains', service.category).limit(200).get(),
    ]);
    const targetUids = new Set();
    storeFollowers.docs.forEach((d) => targetUids.add(d.id));
    catFollowers.docs.forEach((d) => targetUids.add(d.id));
    targetUids.delete(service.ownerUid);
    await Promise.all(Array.from(targetUids).map((uid) => createIdempotentNotification({
        userId: uid,
        type: 'new_service_alert',
        category: 'updates',
        title: `New service from ${service.providerName}`,
        body: `${service.title} is now open for booking in ${service.location}.`,
        actionUrl: `/services/${serviceId}`,
        sourceEventId: `new_srv_${serviceId}`,
        isMarketing: true,
    })));
});
// ---- 6. Wishlist Price Drop & Stock Alerts ----
exports.onProductUpdated = (0, firestore_2.onDocumentUpdated)({ document: 'products/{productId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    const productId = event.params.productId;
    const priceDroppedMeaningfully = after.priceKobo < before.priceKobo &&
        (before.priceKobo - after.priceKobo) / Math.max(1, before.priceKobo) >= 0.05;
    const backInStock = before.stock === 0 && after.stock > 0;
    const outOfStock = before.stock > 0 && after.stock === 0;
    if (!priceDroppedMeaningfully && !backInStock && !outOfStock)
        return;
    const watchers = await db
        .collection('userInterests')
        .where('wishlistProductIds', 'array-contains', productId)
        .limit(200)
        .get();
    const alertType = priceDroppedMeaningfully
        ? 'wishlist_price_drop'
        : backInStock
            ? 'wishlist_back_in_stock'
            : 'wishlist_unavailable';
    const title = priceDroppedMeaningfully
        ? `Price drop on ${after.title}`
        : backInStock
            ? `${after.title} is back in stock`
            : `${after.title} is temporarily unavailable`;
    const body = priceDroppedMeaningfully
        ? `Now ₦${Math.round(after.priceKobo / 100).toLocaleString()} (was ₦${Math.round(before.priceKobo / 100).toLocaleString()}).`
        : backInStock
            ? `Grab it now from ${after.vendorName} while stock lasts.`
            : `${after.vendorName} is currently sold out of this saved item.`;
    await Promise.all(watchers.docs.map((d) => createIdempotentNotification({
        userId: d.id,
        type: alertType,
        category: 'updates',
        title,
        body,
        actionUrl: `/products/${productId}`,
        sourceEventId: `${alertType}_${productId}_${after.priceKobo}_${after.stock}`,
    })));
});
// ---- 7. YardPlug Promote Campaign Notifications ----
exports.onPromotionWritten = (0, firestore_2.onDocumentWritten)({ document: 'promotions/{promotionId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after)
        return;
    const promoId = event.params.promotionId;
    if (!before) {
        await createIdempotentNotification({
            userId: after.vendorUid,
            type: 'promo_submitted',
            category: 'promotions',
            title: 'Promotion submitted for review',
            body: `Your YardPlug Promote request for "${after.listingTitle}" is pending approval.`,
            actionUrl: '/sell?tab=promote',
            sourceEventId: `promo_submitted_${promoId}`,
        });
        return;
    }
    if (before.status !== after.status) {
        const renewalSuffix = Number(after.renewalCount || 0) > 0 ? `_r${Number(after.renewalCount)}` : '';
        const copy = {
            approved: {
                title: 'Promotion approved',
                body: `"${after.listingTitle}" has been approved for YardPlug Promote.`,
            },
            rejected: {
                title: 'Promotion rejected',
                body: after.rejectionReason
                    ? `"${after.listingTitle}" was declined: ${after.rejectionReason}`
                    : `"${after.listingTitle}" was declined. Review campaign guidelines and renew/resubmit.`,
            },
            active: {
                title: 'Promotion is now live!',
                body: `"${after.listingTitle}" is now featured at the top of YardPlug for ${Number(after.durationDays || 3)} days.`,
            },
            ended: {
                title: 'Promotion ended',
                body: `Your promotion for "${after.listingTitle}" has ended. Renew anytime to keep buyers seeing it first.`,
            },
        };
        if (copy[after.status]) {
            await createIdempotentNotification({
                userId: after.vendorUid,
                type: `promo_${after.status}`,
                category: 'promotions',
                title: copy[after.status].title,
                body: copy[after.status].body,
                actionUrl: '/sell?tab=promote',
                sourceEventId: `promo_${promoId}_${after.status}${renewalSuffix}`,
            });
        }
    }
});
// ---- 8. Scheduled Jobs & Campaign Dispatcher ----
exports.processScheduledNotificationJobs = (0, scheduler_1.onSchedule)('every 10 minutes', async () => {
    const nowTs = admin.firestore.Timestamp.now();
    // Process pending notificationJobs (max 3 attempts)
    const jobsSnap = await db
        .collection('notificationJobs')
        .where('status', '==', 'pending')
        .where('scheduledAt', '<=', nowTs)
        .limit(100)
        .get();
    for (const jobDoc of jobsSnap.docs) {
        const job = jobDoc.data();
        const attempts = Number(job.attempts || 0);
        if (attempts >= 3) {
            await jobDoc.ref.update({
                status: 'failed',
                lastError: 'Exceeded maximum retry attempts (3)',
                processedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            continue;
        }
        try {
            await jobDoc.ref.update({ status: 'processing', attempts: attempts + 1 });
            if (String(job.type).startsWith('abandoned_cart')) {
                const cartSnap = await db.collection('carts').doc(job.userId).get();
                if (!cartSnap.exists || cartSnap.data()?.status !== 'active') {
                    await jobDoc.ref.update({ status: 'cancelled' });
                    continue;
                }
                await createIdempotentNotification({
                    userId: job.userId,
                    type: job.type,
                    category: 'updates',
                    title: 'You left items in your cart',
                    body: 'Your YardPlug cart is still waiting. Complete your order before items sell out.',
                    actionUrl: '/cart',
                    sourceEventId: `job_${jobDoc.id}`,
                    isMarketing: true,
                });
            }
            else if (String(job.type).startsWith('booking_reminder')) {
                const bookingSnap = await db.collection('bookings').doc(job.referenceId).get();
                if (!bookingSnap.exists || ['cancelled', 'rejected', 'completed'].includes(bookingSnap.data()?.status)) {
                    await jobDoc.ref.update({ status: 'cancelled' });
                    continue;
                }
                const b = bookingSnap.data();
                const is1h = String(job.type).includes('1h');
                await createIdempotentNotification({
                    userId: job.userId,
                    type: job.type,
                    category: 'bookings',
                    title: is1h ? 'Booking starting in 1 hour' : 'Upcoming booking tomorrow',
                    body: `${b.serviceTitle} with ${b.providerName} (${b.appointmentSlot}).`,
                    actionUrl: '/bookings',
                    sourceEventId: `job_${jobDoc.id}`,
                    bypassQuietHours: is1h,
                });
            }
            await jobDoc.ref.update({
                status: 'sent',
                processedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        catch (err) {
            const nextAttempts = attempts + 1;
            await jobDoc.ref.update({
                status: nextAttempts >= 3 ? 'failed' : 'pending',
                lastError: err instanceof Error ? err.message.slice(0, 300) : 'Job processing error',
                processedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
    }
    // Process due Admin Notification Campaigns
    const campaignsSnap = await db
        .collection('notificationCampaigns')
        .where('status', '==', 'scheduled')
        .where('scheduledAt', '<=', nowTs)
        .limit(10)
        .get();
    for (const campDoc of campaignsSnap.docs) {
        const camp = campDoc.data();
        await campDoc.ref.update({ status: 'sending' });
        try {
            let usersQuery = db.collection('users');
            if (camp.audience === 'all_sellers') {
                usersQuery = usersQuery.where('vendorStatus', '==', 'approved');
            }
            else if (camp.audience === 'all_buyers') {
                usersQuery = usersQuery.where('vendorStatus', '==', 'none');
            }
            else if (camp.audience === 'location' && camp.targetValue) {
                usersQuery = usersQuery.where('location', '==', camp.targetValue);
            }
            const userSnap = await usersQuery.limit(500).get();
            await Promise.all(userSnap.docs.map((u) => createIdempotentNotification({
                userId: u.id,
                type: 'admin_campaign',
                category: 'promotions',
                title: camp.title,
                body: camp.message,
                actionUrl: camp.actionUrl || '/explore',
                sourceEventId: `campaign_${campDoc.id}`,
                isMarketing: true,
            })));
            await campDoc.ref.update({
                status: 'sent',
                sentAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        catch (err) {
            v2_1.logger.error('Failed to dispatch campaign', { campaignId: campDoc.id, err });
            await campDoc.ref.update({ status: 'failed' });
        }
    }
    // Expire active promotions whose duration window has elapsed and remove sponsored boost from product
    try {
        const expiredPromosSnap = await db
            .collection('promotions')
            .where('status', '==', 'active')
            .where('expiresAt', '<=', nowTs)
            .limit(100)
            .get();
        for (const promoDoc of expiredPromosSnap.docs) {
            const promoData = promoDoc.data();
            const batch = db.batch();
            batch.update(promoDoc.ref, {
                status: 'ended',
                endedAt: nowTs,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            const productId = typeof promoData.productId === 'string' ? promoData.productId.trim() : '';
            if (productId) {
                const productRef = db.collection('products').doc(productId);
                const productSnap = await productRef.get();
                if (productSnap.exists && productSnap.data()?.activePromotionId === promoDoc.id) {
                    batch.update(productRef, {
                        isSponsored: false,
                        promotedUntil: admin.firestore.FieldValue.delete(),
                        activePromotionId: admin.firestore.FieldValue.delete(),
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                }
            }
            await batch.commit();
        }
    }
    catch (err) {
        v2_1.logger.warn('Could not sweep expired promotions:', err);
    }
});
// ---- 9. Vendor Verification Status Notifications ----
exports.onVendorApplicationWritten = (0, firestore_2.onDocumentWritten)({ document: 'vendorApplications/{applicationId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after)
        return;
    const appId = event.params.applicationId;
    const applicantUid = String(after.applicantUid || after.userId || '');
    const businessName = String(after.businessName || 'Your store');
    const prevStatus = before?.status ? String(before.status) : null;
    const nextStatus = String(after.status || '');
    if (!applicantUid || nextStatus === 'draft')
        return;
    if (prevStatus === nextStatus)
        return;
    const isRestored = prevStatus === 'suspended' && nextStatus === 'approved';
    const isResubmitted = (prevStatus === 'more_info_required' || prevStatus === 'rejected') && nextStatus === 'pending';
    const eventKey = isRestored
        ? 'restored'
        : isResubmitted
            ? `resubmitted_${Date.now()}`
            : nextStatus;
    let copy = null;
    if (nextStatus === 'pending') {
        copy = {
            type: isResubmitted ? 'vendor_application_resubmitted' : 'vendor_application_submitted',
            title: isResubmitted
                ? 'Updated application submitted'
                : 'Vendor application received',
            body: isResubmitted
                ? `We received your updated details for ${businessName}. Our team will review it shortly.`
                : `Your application for ${businessName} is pending review. We will notify you once checked.`,
            sendEmail: true,
        };
    }
    else if (nextStatus === 'under_review') {
        copy = {
            type: 'vendor_application_under_review',
            title: 'Application under review',
            body: `An admin is currently reviewing your vendor application for ${businessName}.`,
            sendEmail: false,
        };
    }
    else if (nextStatus === 'more_info_required') {
        const note = String(after.infoRequestNote || after.reviewNote || '').trim();
        copy = {
            type: 'vendor_application_more_info',
            title: 'Action needed: more info requested',
            body: note
                ? `${businessName} needs a quick update: ${note}`
                : `Please update your application for ${businessName} with additional details and resubmit.`,
            sendEmail: true,
        };
    }
    else if (isRestored) {
        copy = {
            type: 'vendor_account_restored',
            title: 'Vendor account restored',
            body: `${businessName} has been restored on YardPlug. You can publish listings and accept orders again.`,
            sendEmail: true,
        };
    }
    else if (nextStatus === 'approved') {
        copy = {
            type: 'vendor_application_approved',
            title: 'Vendor application approved',
            body: `Congratulations! ${businessName} is verified and ready to publish products and services.`,
            sendEmail: true,
        };
    }
    else if (nextStatus === 'rejected') {
        const reason = String(after.rejectionReason || after.reviewNote || '').trim();
        copy = {
            type: 'vendor_application_rejected',
            title: 'Vendor application not approved',
            body: reason
                ? `${businessName} was declined: ${reason}. You may update and resubmit where applicable.`
                : `${businessName} was not approved at this time. Review guidelines and resubmit when ready.`,
            sendEmail: true,
        };
    }
    else if (nextStatus === 'suspended') {
        const reason = String(after.rejectionReason || after.reviewNote || '').trim();
        copy = {
            type: 'vendor_account_suspended',
            title: 'Vendor account suspended',
            body: reason
                ? `${businessName} has been temporarily suspended: ${reason}. Existing orders remain intact.`
                : `${businessName} has been temporarily suspended. Existing orders remain intact.`,
            sendEmail: true,
        };
    }
    if (!copy)
        return;
    await createIdempotentNotification({
        userId: applicantUid,
        type: copy.type,
        category: 'updates',
        title: copy.title,
        body: copy.body,
        actionUrl: '/sell',
        sourceEventId: `vendor_app_${appId}_${eventKey}`,
        bypassQuietHours: true,
        sendEmail: copy.sendEmail,
    });
});
/* -------------------------------------------------------------------------- */
/* Flutterwave V4 Webhook (HMAC-SHA256 Base64 + Server-Side Re-Verification)  */
/* -------------------------------------------------------------------------- */
function timingSafeEqualString(a, b) {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length)
        return false;
    return crypto.timingSafeEqual(bufA, bufB);
}
function verifyFlutterwaveV4Signature(rawBody, signatureHeader, secretHash) {
    if (!rawBody?.length || !signatureHeader || !secretHash)
        return false;
    const expectedBase64 = crypto
        .createHmac('sha256', secretHash)
        .update(rawBody)
        .digest('base64');
    return timingSafeEqualString(expectedBase64, signatureHeader.trim());
}
async function fetchFlutterwaveV4AccessToken(clientId, clientSecret) {
    const tokenRes = await fetch('https://idp.flutterwave.com/realms/flutterwave/protocol/openid-connect/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'client_credentials',
        }).toString(),
    });
    if (!tokenRes.ok) {
        throw new Error(`Flutterwave V4 OAuth token request failed with HTTP ${tokenRes.status}`);
    }
    const tokenJson = (await tokenRes.json());
    if (!tokenJson.access_token) {
        throw new Error('Flutterwave V4 OAuth response did not include access_token');
    }
    return tokenJson.access_token;
}
async function verifyChargeWithFlutterwave(params) {
    const clientId = (process.env.FLUTTERWAVE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.FLUTTERWAVE_CLIENT_SECRET || '').trim();
    const flwEnv = (process.env.FLUTTERWAVE_ENV || 'live').trim().toLowerCase();
    // Preferred path: official Flutterwave V4 OAuth 2.0 + /charges/{id} retrieval.
    if (clientId && clientSecret && params.chargeId && /^[a-zA-Z0-9_-]{3,120}$/.test(params.chargeId)) {
        const baseUrl = flwEnv === 'sandbox'
            ? 'https://developersandbox-api.flutterwave.com'
            : 'https://api.flutterwave.com';
        const accessToken = await fetchFlutterwaveV4AccessToken(clientId, clientSecret);
        const traceId = `yp-wh-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        const res = await fetch(`${baseUrl}/charges/${encodeURIComponent(params.chargeId)}`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'X-Trace-Id': traceId,
                'Content-Type': 'application/json',
            },
        });
        if (res.status >= 500) {
            throw new Error(`Flutterwave V4 retrieve charge failed with HTTP ${res.status}`);
        }
        const json = (await res.json().catch(() => null));
        if (!res.ok || !json?.data) {
            return {
                verified: false,
                verificationSource: 'flutterwave_v4_oauth',
                status: 'not_found',
                reference: params.reference,
                chargeId: params.chargeId,
                amountNgn: 0,
                currency: '',
                reason: `V4 charge lookup returned HTTP ${res.status}`,
            };
        }
        const tx = json.data;
        const txStatus = String(tx.status || '').toLowerCase();
        const txCurrency = String(tx.currency || '').toUpperCase();
        const txAmount = Number(tx.amount || 0);
        const txRef = String(tx.reference || params.reference);
        const verified = (txStatus === 'succeeded' || txStatus === 'successful') &&
            txCurrency === 'NGN' &&
            txAmount >= BLUE_TICK_FEE_NGN &&
            (!params.reference || txRef === params.reference);
        return {
            verified,
            verificationSource: 'flutterwave_v4_oauth',
            status: txStatus,
            reference: txRef,
            chargeId: String(tx.id ?? params.chargeId),
            amountNgn: txAmount,
            currency: txCurrency,
            reason: verified ? undefined : `status=${txStatus}, currency=${txCurrency}, amount=${txAmount}`,
        };
    }
    // Fallback path when only V3 FLUTTERWAVE_SECRET_KEY is configured.
    if (params.secretKey && params.chargeId && /^\d{1,32}$/.test(params.chargeId)) {
        const res = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(params.chargeId)}/verify`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${params.secretKey}`,
                'Content-Type': 'application/json',
            },
        });
        if (res.status >= 500) {
            throw new Error(`Flutterwave V3 verify failed with HTTP ${res.status}`);
        }
        const json = (await res.json().catch(() => null));
        if (!res.ok || json?.status !== 'success' || !json?.data) {
            return {
                verified: false,
                verificationSource: 'flutterwave_v3_key',
                status: 'not_found',
                reference: params.reference,
                chargeId: params.chargeId,
                amountNgn: 0,
                currency: '',
                reason: `V3 transaction verify returned HTTP ${res.status}`,
            };
        }
        const tx = json.data;
        const txStatus = String(tx.status || '').toLowerCase();
        const txCurrency = String(tx.currency || '').toUpperCase();
        const txAmount = Number(tx.amount || 0);
        const txRef = String(tx.tx_ref || params.reference);
        const verified = txStatus === 'successful' &&
            txCurrency === 'NGN' &&
            txAmount >= BLUE_TICK_FEE_NGN &&
            (!params.reference || txRef === params.reference);
        return {
            verified,
            verificationSource: 'flutterwave_v3_key',
            status: txStatus,
            reference: txRef,
            chargeId: String(tx.id ?? params.chargeId),
            amountNgn: txAmount,
            currency: txCurrency,
            reason: verified ? undefined : `status=${txStatus}, currency=${txCurrency}, amount=${txAmount}`,
        };
    }
    return {
        verified: false,
        verificationSource: 'unavailable',
        status: 'unverified',
        reference: params.reference,
        chargeId: params.chargeId,
        amountNgn: 0,
        currency: '',
        reason: 'Server re-verification skipped: configure FLUTTERWAVE_CLIENT_ID and FLUTTERWAVE_CLIENT_SECRET (V4) or ensure numeric V3 transaction id.',
    };
}
exports.flutterwaveWebhookV4 = (0, https_1.onRequest)({
    region: 'europe-west2',
    secrets: [FLUTTERWAVE_WEBHOOK_HASH, FLUTTERWAVE_SECRET_KEY],
    maxInstances: 10,
}, async (req, res) => {
    if (req.method !== 'POST') {
        res.set('Allow', 'POST');
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const secretHash = (FLUTTERWAVE_WEBHOOK_HASH.value() || '').trim();
    const secretKey = (FLUTTERWAVE_SECRET_KEY.value() || '').trim();
    const signatureHeader = String(req.header('flutterwave-signature') || '').trim();
    if (!secretHash) {
        v2_1.logger.error('flutterwaveWebhookV4: FLUTTERWAVE_WEBHOOK_HASH secret is not configured');
        res.status(500).json({ error: 'Webhook secret not configured' });
        return;
    }
    if (!verifyFlutterwaveV4Signature(req.rawBody, signatureHeader, secretHash)) {
        v2_1.logger.warn('flutterwaveWebhookV4: Rejected request with invalid flutterwave-signature');
        res.status(401).json({ error: 'Invalid webhook signature' });
        return;
    }
    const payload = (req.body && typeof req.body === 'object' ? req.body : {});
    const eventType = String(payload.type || payload.event || 'unknown').slice(0, 100);
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    const chargeId = data.id !== undefined ? String(data.id).trim().slice(0, 120) : '';
    const reference = String(data.reference || data.tx_ref || '').trim().slice(0, 120);
    // Deterministic idempotency key derived from raw body hash so replays are safe.
    const bodyHash = crypto.createHash('sha256').update(req.rawBody).digest('hex').slice(0, 32);
    const eventDocId = `flw_${bodyHash}`;
    const eventRef = db.collection('flutterwaveWebhookEvents').doc(eventDocId);
    const existing = await eventRef.get();
    if (existing.exists) {
        res.status(200).json({ received: true, duplicate: true });
        return;
    }
    let check;
    try {
        check = await verifyChargeWithFlutterwave({
            chargeId,
            reference,
            secretKey,
        });
    }
    catch (err) {
        // Return 500 on transient upstream verification failures so Flutterwave retries.
        v2_1.logger.error('flutterwaveWebhookV4: Upstream verification error', err);
        res.status(500).json({ error: 'Temporary verification failure' });
        return;
    }
    try {
        await eventRef.create({
            id: eventDocId,
            eventType,
            chargeId,
            reference: check.reference || reference,
            verified: check.verified,
            verificationSource: check.verificationSource,
            transactionStatus: check.status,
            amountNgn: check.amountNgn,
            currency: check.currency,
            reason: check.reason || null,
            receivedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
    catch (err) {
        const code = err?.code;
        if (code === 6 || code === 'already-exists') {
            res.status(200).json({ received: true, duplicate: true });
            return;
        }
        v2_1.logger.error('flutterwaveWebhookV4: Failed to persist webhook audit event', err);
        res.status(500).json({ error: 'Could not record webhook event' });
        return;
    }
    // Important: Payment verification never auto-grants Blue Tick without manual admin identity review.
    v2_1.logger.info('flutterwaveWebhookV4: Processed signed webhook', {
        eventDocId,
        eventType,
        reference: check.reference || reference,
        verified: check.verified,
        verificationSource: check.verificationSource,
        transactionStatus: check.status,
    });
    res.status(200).json({
        received: true,
        verified: check.verified,
        verificationSource: check.verificationSource,
    });
});
// ---- 10. Support Chat (User <-> Admin) Trigger ----
exports.onSupportMessageCreated = (0, firestore_2.onDocumentCreated)({ document: 'supportThreads/{threadId}/messages/{messageId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
    const msg = event.data?.data();
    if (!msg)
        return;
    const { threadId, messageId } = event.params;
    const threadSnap = await db.collection('supportThreads').doc(threadId).get();
    if (!threadSnap.exists)
        return;
    const thread = threadSnap.data();
    if (msg.senderRole === 'admin') {
        if (!thread.userUid)
            return;
        await createIdempotentNotification({
            userId: String(thread.userUid),
            type: 'support_admin_reply',
            category: 'messages',
            title: 'YardPlug Support replied',
            body: String(msg.text || '').slice(0, 140),
            actionUrl: '/profile?section=help',
            sourceEventId: `support_${threadId}_${messageId}`,
            bypassQuietHours: true,
        });
        return;
    }
    const adminUids = new Set();
    const [adminsSnap, defaultAdminSnap] = await Promise.all([
        db.collection('admins').limit(20).get(),
        db.collection('users').where('email', '==', 'iconicfootball36@gmail.com').limit(5).get(),
    ]);
    adminsSnap.docs.forEach((d) => adminUids.add(d.id));
    defaultAdminSnap.docs.forEach((d) => adminUids.add(d.id));
    adminUids.delete(String(msg.senderUid || ''));
    await Promise.all(Array.from(adminUids).map((adminUid) => createIdempotentNotification({
        userId: adminUid,
        type: 'support_user_message',
        category: 'messages',
        title: `Support message from ${thread.userName || msg.senderName || 'User'}`,
        body: String(msg.text || '').slice(0, 140),
        actionUrl: '/admin?tab=support',
        sourceEventId: `support_${threadId}_${messageId}_${adminUid}`,
        bypassQuietHours: true,
    })));
});
//# sourceMappingURL=index.js.map