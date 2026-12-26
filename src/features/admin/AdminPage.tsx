import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone, ShieldCheck } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { CampaignAudience } from '../../types/marketplace';
import { NIGERIA_LOCATIONS, formatDateUTC, formatNaira } from '../../utils/format';

type AdminTab = 'analytics' | 'vendors' | 'promotions' | 'campaigns' | 'listings' | 'reports' | 'logs';

export const AdminPage: React.FC = () => {
  const {
    isAdmin,
    stores,
    products,
    services,
    orders,
    bookings,
    vendorApplications,
    reports,
    auditLogs,
    promotions,
    campaigns,
    deliveryLogs,
    notificationJobs,
    approveVendorApplication,
    rejectVendorApplication,
    moderateListing,
    resolveReport,
    updatePromotionStatus,
    createNotificationCampaign,
    cancelNotificationCampaign,
    previewNotificationCampaign,
  } = useMarketplace();
  const navigate = useNavigate();
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [campTitle, setCampTitle] = useState('');
  const [campMessage, setCampMessage] = useState('');
  const [campAudience, setCampAudience] = useState<CampaignAudience>('all_users');
  const [campTarget, setCampTarget] = useState('');
  const [campActionUrl, setCampActionUrl] = useState('/explore');
  const [campScheduledAt, setCampScheduledAt] = useState('');
  const [rejectNote, setRejectNote] = useState('');

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F5F7FA] text-[#172C35] mx-auto flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Admin access required</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            This console is restricted to authorized administrators verified by Firestore security rules. Sign in with an admin account or choose Admin Demo to preview the interface locally.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full min-h-[46px] rounded-xl bg-[#172C35] text-white text-sm font-bold"
          >
            Go to sign in
          </button>
        </div>
      </div>
    );
  }

  const pendingApps = vendorApplications.filter((a) => a.status === 'pending');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div>
        <p className="text-xs font-semibold text-[#2457D6]">Role-Based Admin Console</p>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">YardPlug Oversight</h1>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['analytics', 'Analytics'],
            ['vendors', `Applications (${pendingApps.length})`],
            ['promotions', `Promotions (${promotions.filter((p) => p.status === 'pending').length})`],
            ['campaigns', 'Campaigns'],
            ['listings', 'Listings'],
            ['reports', `Reports (${reports.length})`],
            ['logs', 'Audit logs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[40px] px-4 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 ${
              tab === key
                ? 'bg-[#172C35] text-white border-[#172C35]'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'analytics' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Approved stores</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">{stores.length}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Pending vendor apps</p>
            <p className="mt-2 text-2xl font-extrabold text-[#2457D6] tabular-nums">{pendingApps.length}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Active products</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {products.filter((p) => p.status === 'active').length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Active services</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {services.filter((s) => s.status === 'active').length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Total orders</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">{orders.length}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Total bookings</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">{bookings.length}</p>
          </div>
        </div>
      )}

      {tab === 'vendors' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {vendorApplications.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No vendor applications in queue.</p>
          ) : (
            vendorApplications.map((app) => (
              <div key={app.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#172C35]">{app.businessName}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{app.description}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {app.category} · {app.location} · {app.contactPhone} · Status: {app.status}
                  </p>
                </div>
                {app.status === 'pending' && (
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => approveVendorApplication(app.id)}
                      className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectVendorApplication(app.id)}
                      className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-red-700"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'promotions' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <label htmlFor="promo-reject-note" className="block text-xs font-medium text-slate-600 mb-1">
              Optional rejection note (sent to vendor when declining a campaign)
            </label>
            <input
              id="promo-reject-note"
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="e.g., Clarify product image or pricing details before promoting"
              className="w-full min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {promotions.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No YardPlug Promote requests yet.</p>
            ) : (
              promotions.map((promo) => (
                <div key={promo.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-[#172C35]">{promo.listingTitle}</p>
                    <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                      {promo.storeName} · {formatNaira(promo.budgetKobo)} · {promo.durationDays} days · Status: {promo.status}
                    </p>
                    {promo.rejectionReason && (
                      <p className="text-xs text-red-700 mt-0.5">Note: {promo.rejectionReason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {promo.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void updatePromotionStatus(promo.id, 'approved')}
                          className="min-h-[36px] px-3.5 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void updatePromotionStatus(promo.id, 'rejected', rejectNote.trim() || 'Did not meet campaign guidelines')}
                          className="min-h-[36px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-red-700"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {promo.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => void updatePromotionStatus(promo.id, 'active')}
                        className="min-h-[36px] px-3.5 rounded-xl bg-[#B8E34A] text-[#172C35] text-xs font-semibold"
                      >
                        Mark active
                      </button>
                    )}
                    {promo.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void updatePromotionStatus(promo.id, 'ended')}
                        className="min-h-[36px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        End campaign
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'campaigns' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!campTitle.trim() || !campMessage.trim()) return;
                await createNotificationCampaign({
                  title: campTitle.trim(),
                  message: campMessage.trim(),
                  audience: campAudience,
                  targetValue: campAudience === 'location' || campAudience === 'category' ? campTarget.trim() : undefined,
                  actionUrl: campActionUrl.trim() || '/explore',
                  scheduledAt: campScheduledAt || undefined,
                });
                setCampTitle('');
                setCampMessage('');
                setCampScheduledAt('');
              }}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
            >
              <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#2457D6]" /> Official announcement
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Draft or schedule announcements for dispatch by the Cloud Functions scheduler. Delivery counts appear only from real delivery logs.
              </p>
              <input
                required
                maxLength={120}
                value={campTitle}
                onChange={(e) => setCampTitle(e.target.value)}
                placeholder="Campaign title"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
              <textarea
                required
                rows={3}
                maxLength={300}
                value={campMessage}
                onChange={(e) => setCampMessage(e.target.value)}
                placeholder="Clear, concise announcement message..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm"
              />
              <select
                value={campAudience}
                onChange={(e) => setCampAudience(e.target.value as CampaignAudience)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all_users">All users</option>
                <option value="all_buyers">All buyers</option>
                <option value="all_sellers">All sellers</option>
                <option value="location">Specific location</option>
                <option value="category">Specific category</option>
              </select>
              {campAudience === 'location' && (
                <select
                  value={campTarget}
                  onChange={(e) => setCampTarget(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select location</option>
                  {NIGERIA_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              )}
              {campAudience === 'category' && (
                <input
                  value={campTarget}
                  onChange={(e) => setCampTarget(e.target.value)}
                  placeholder="Category slug (e.g., fashion, beauty)"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              )}
              <input
                value={campActionUrl}
                onChange={(e) => setCampActionUrl(e.target.value)}
                placeholder="Action path (e.g., /explore)"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
              <div>
                <label htmlFor="camp-sched" className="block text-xs font-medium text-slate-600 mb-1">
                  Schedule time (optional — leave blank to save draft)
                </label>
                <input
                  id="camp-sched"
                  type="datetime-local"
                  value={campScheduledAt}
                  onChange={(e) => setCampScheduledAt(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
              >
                {campScheduledAt ? 'Schedule campaign' : 'Save draft'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {campaigns.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No campaigns created yet.</p>
              ) : (
                campaigns.map((camp) => (
                  <div key={camp.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#172C35]">{camp.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{camp.message}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Audience: {camp.audience}{camp.targetValue ? ` (${camp.targetValue})` : ''} · Status: {camp.status}
                        {camp.scheduledAt ? ` · Scheduled ${formatDateUTC(camp.scheduledAt)}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => previewNotificationCampaign(camp.id)}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold"
                      >
                        Preview
                      </button>
                      {(camp.status === 'draft' || camp.status === 'scheduled') && (
                        <button
                          type="button"
                          onClick={() => void cancelNotificationCampaign(camp.id)}
                          className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-700"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-[#172C35]">
                Delivery logs ({deliveryLogs.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {deliveryLogs.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">
                    Delivery logs populate automatically once Cloud Functions process live notification events.
                  </p>
                ) : (
                  deliveryLogs.map((log) => (
                    <div key={log.id} className="px-5 py-3 text-xs">
                      <p className="font-semibold text-[#172C35]">
                        {log.channel.toUpperCase()} · {log.status}
                      </p>
                      <p className="text-slate-500 truncate">{log.providerResponse || log.notificationId}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-[#172C35]">
                Scheduled &amp; failed jobs ({notificationJobs.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {notificationJobs.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">
                    No scheduled abandoned-cart or booking-reminder jobs in queue.
                  </p>
                ) : (
                  notificationJobs.map((job) => (
                    <div key={job.id} className="px-5 py-3 text-xs">
                      <p className="font-semibold text-[#172C35]">
                        {job.type} · {job.status} (attempts: {job.attempts})
                      </p>
                      <p className="text-slate-500">
                        {job.lastError ? `Error: ${job.lastError}` : `Due ${formatDateUTC(job.scheduledAt)}`}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'listings' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {products.map((p) => (
            <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#172C35] truncate">{p.title}</p>
                <p className="text-xs text-slate-500 tabular-nums">
                  Product · {p.vendorName} · {formatNaira(p.priceKobo)} · {p.status}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => moderateListing('product', p.id, p.status === 'active' ? 'paused' : 'active')}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold"
                >
                  {p.status === 'active' ? 'Pause' : 'Restore'}
                </button>
                <button
                  type="button"
                  onClick={() => moderateListing('product', p.id, 'removed')}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-700"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {reports.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No open reports.</p>
          ) : (
            reports.map((rep) => (
              <div key={rep.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#172C35]">
                    {rep.targetType} report ({rep.targetId})
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{rep.reason}</p>
                  <p className="text-xs text-slate-500 mt-1">Status: {rep.status}</p>
                </div>
                {rep.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => resolveReport(rep.id, 'resolved')}
                    className="min-h-[36px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold"
                  >
                    Resolve
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No admin actions recorded yet in this session.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-4">
                <p className="text-sm font-semibold text-[#172C35]">{log.action}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {log.targetPath} · {formatDateUTC(log.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
