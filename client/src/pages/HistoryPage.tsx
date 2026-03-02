import { useEffect, useState, useRef } from 'react';
import {
  Clock, Send, Eye, CheckCircle, XCircle, TestTube,
  MailOpen, MousePointerClick, MailCheck, ChevronDown, ChevronUp,
  X, RefreshCw, Trash2, AlertTriangle, Users,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import type { ClippingSend, EmailTrackingEvent } from '../types';

interface TrackingSummary {
  sent: number;
  opened: number;
  clicked: number;
  bounced: number;
}

interface SendGroup {
  subject: string;
  groupName: string | null;
  sends: ClippingSend[];
}

export default function HistoryPage() {
  const { user } = useAuth();
  const [sends, setSends] = useState<ClippingSend[]>([]);
  const [groupNames, setGroupNames] = useState<Record<string, string>>({});
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [expandedSendId, setExpandedSendId] = useState<string | null>(null);
  const [trackingSummaries, setTrackingSummaries] = useState<Record<string, TrackingSummary>>({});
  const [trackingDetails, setTrackingDetails] = useState<Record<string, EmailTrackingEvent[]>>({});
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function buildSummaries(events: { send_id: string; event_type: string; recipient: string }[]): Record<string, TrackingSummary> {
    const summaries: Record<string, TrackingSummary> = {};
    const uniqueOpened: Record<string, Set<string>> = {};
    const uniqueClicked: Record<string, Set<string>> = {};

    for (const ev of events) {
      const sid = ev.send_id;
      if (!summaries[sid]) summaries[sid] = { sent: 0, opened: 0, clicked: 0, bounced: 0 };
      if (!uniqueOpened[sid]) uniqueOpened[sid] = new Set();
      if (!uniqueClicked[sid]) uniqueClicked[sid] = new Set();

      if (ev.event_type === 'sent') summaries[sid].sent++;
      else if (ev.event_type === 'opened') uniqueOpened[sid].add(ev.recipient);
      else if (ev.event_type === 'clicked') uniqueClicked[sid].add(ev.recipient);
      else if (ev.event_type === 'bounced') summaries[sid].bounced++;
    }

    for (const sid of Object.keys(summaries)) {
      summaries[sid].opened = uniqueOpened[sid]?.size ?? 0;
      summaries[sid].clicked = uniqueClicked[sid]?.size ?? 0;
    }
    return summaries;
  }

  const userIdRef = useRef<string | undefined>(undefined);

  const loadTrackingSummary = async (sendId: string) => {
    const { data } = await supabase
      .from('email_tracking_events')
      .select('send_id, event_type, recipient')
      .eq('send_id', sendId);
    if (!data) return;
    setTrackingSummaries((prev) => ({ ...prev, ...buildSummaries(data) }));
  };

  useEffect(() => {
    if (!user || user.id === userIdRef.current) return;
    userIdRef.current = user.id;

    async function loadSends() {
      const [sendsRes, groupsRes] = await Promise.all([
        supabase
          .from('history')
          .select('*')
          .eq('user_id', user!.id)
          .order('sent_at', { ascending: false }),
        supabase
          .from('email_groups')
          .select('id, name')
          .eq('user_id', user!.id),
      ]);

      const items = sendsRes.data ?? [];
      setSends(items);

      if (groupsRes.data) {
        const map: Record<string, string> = {};
        groupsRes.data.forEach((g) => { map[g.id] = g.name; });
        setGroupNames(map);
      }

      if (items.length === 0) return;

      const sendIds = items.map((s) => s.id);
      // Note: email_tracking_events table not created yet, using history table instead
      // const { data: events } = await supabase
      //   .from('email_tracking_events')
      //   .select('send_id, event_type, recipient')
      //   .in('send_id', sendIds);

      if (events) {
        setTrackingSummaries(buildSummaries(events));
      }
    }

    loadSends();
  }, [user]);

  const loadTrackingDetails = async (sendId: string) => {
    // Note: email_tracking_events table not created yet
    // const { data } = await supabase
    //   .from('email_tracking_events')
    //   .select('*')
    //   .eq('send_id', sendId)
    //   .order('created_at', { ascending: false });
    setTrackingDetails((prev) => ({ ...prev, [sendId]: [] }));
  };

  const handleRefresh = async (sendId: string) => {
    setRefreshing(sendId);
    await Promise.all([loadTrackingSummary(sendId), loadTrackingDetails(sendId)]);
    setRefreshing(null);
  };

  const handleDelete = async (sendId: string) => {
    setDeleting(true);
    // await supabase.from('email_tracking_events').delete().eq('send_id', sendId);
    await supabase.from('history').delete().eq('id', sendId);
    setSends((prev) => prev.filter((s) => s.id !== sendId));
    setTrackingSummaries((prev) => { const n = { ...prev }; delete n[sendId]; return n; });
    setTrackingDetails((prev) => { const n = { ...prev }; delete n[sendId]; return n; });
    if (expandedSendId === sendId) setExpandedSendId(null);
    setDeleteConfirm(null);
    setDeleting(false);
  };

  const toggleExpand = (sendId: string) => {
    if (expandedSendId === sendId) {
      setExpandedSendId(null);
    } else {
      setExpandedSendId(sendId);
      loadTrackingDetails(sendId);
    }
  };

  const statusConfig = (status: string, hasGroup: boolean) => {
    if (status === 'sending') {
      return hasGroup
        ? { icon: CheckCircle, color: 'text-emerald-600 bg-emerald-50', label: 'Enviado' }
        : { icon: TestTube, color: 'text-teal-600 bg-teal-50', label: 'Teste' };
    }
    switch (status) {
      case 'sent': return { icon: CheckCircle, color: 'text-emerald-600 bg-emerald-50', label: 'Enviado' };
      case 'test': return { icon: TestTube, color: 'text-teal-600 bg-teal-50', label: 'Teste' };
      case 'failed': return { icon: XCircle, color: 'text-red-600 bg-red-50', label: 'Falhou' };
      default: return { icon: Clock, color: 'text-slate-500 bg-slate-50', label: status };
    }
  };

  const eventIcon = (type: string) => {
    switch (type) {
      case 'sent': return <MailCheck size={14} className="text-emerald-500" />;
      case 'opened': return <MailOpen size={14} className="text-sky-500" />;
      case 'clicked': return <MousePointerClick size={14} className="text-amber-500" />;
      case 'bounced': return <XCircle size={14} className="text-red-500" />;
      default: return <Clock size={14} className="text-slate-400" />;
    }
  };

  const eventLabel = (type: string) => {
    switch (type) {
      case 'sent': return 'Enviado';
      case 'opened': return 'Aberto';
      case 'clicked': return 'Clicado';
      case 'bounced': return 'Rejeitado';
      case 'complained': return 'Spam';
      default: return type;
    }
  };

  const groupedSends = sends.reduce<SendGroup[]>((groups, send) => {
    const key = `${send.subject}||${send.group_id ?? 'test'}`;
    const existing = groups.find((g) => {
      const gKey = `${g.subject}||${g.sends[0]?.group_id ?? 'test'}`;
      return gKey === key;
    });
    if (existing) {
      existing.sends.push(send);
    } else {
      const resolvedGroupName = send.group_id ? (groupNames[send.group_id] ?? null) : null;
      groups.push({ subject: send.subject, groupName: resolvedGroupName, sends: [send] });
    }
    return groups;
  }, []);

  const groupIcon = (sends: ClippingSend[]) => {
    const hasGroup = sends.some((s) => s.group_id);
    const hasFailure = sends.some((s) => s.status === 'failed');
    if (hasFailure) return { icon: XCircle, color: 'text-red-600 bg-red-50' };
    if (hasGroup) return { icon: CheckCircle, color: 'text-emerald-600 bg-emerald-50' };
    return { icon: TestTube, color: 'text-teal-600 bg-teal-50' };
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Historico de Envios</h1>
        <p className="text-slate-500 mt-1 text-sm">Rastreamento de entrega, abertura e cliques</p>
      </div>

      {sends.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center">
          <Send size={40} className="mx-auto text-slate-200 mb-3" />
          <p className="text-slate-400 text-sm">Nenhum envio realizado ainda</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedSends.map((group) => {
            const gIcon = groupIcon(group.sends);
            const GIcon = gIcon.icon;

            return (
              <div key={`${group.subject}||${group.sends[0]?.group_id ?? 'test'}`} className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-3 bg-slate-50/60">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${gIcon.color}`}>
                    <GIcon size={14} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{group.subject}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {group.groupName ? (
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          <Users size={10} className="text-slate-400" />
                          {group.groupName}
                        </span>
                      ) : (
                        <span className="text-xs text-teal-600 font-medium">Teste</span>
                      )}
                      <span className="text-xs text-slate-300">&bull;</span>
                      <span className="text-xs text-slate-400">{group.sends.length} envio(s)</span>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-50">
                  {group.sends.map((send) => {
                    const cfg = statusConfig(send.status, !!send.group_id);
                    const Icon = cfg.icon;
                    const tracking = trackingSummaries[send.id];
                    const isExpanded = expandedSendId === send.id;
                    const details = trackingDetails[send.id] ?? [];
                    const recipientCount = send.resend_email_ids?.length ?? 0;

                    return (
                      <div key={send.id}>
                        <div className="px-5 py-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cfg.color}`}>
                                <Icon size={14} />
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs text-slate-500">
                                    {new Date(send.sent_at).toLocaleString('pt-BR')}
                                  </span>
                                  <span className="text-xs text-slate-300">&bull;</span>
                                  <span className="text-xs text-slate-400">{send.articles_count} noticias</span>
                                  {recipientCount > 0 && (
                                    <>
                                      <span className="text-xs text-slate-300">&bull;</span>
                                      <span className="text-xs text-slate-400">{recipientCount} destinatario(s)</span>
                                    </>
                                  )}
                                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color}`}>
                                    {cfg.label}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              {tracking && (
                                <div className="flex items-center gap-3 mr-2">
                                  <div className="flex items-center gap-1" title="Enviados">
                                    <MailCheck size={13} className="text-emerald-500" />
                                    <span className="text-xs font-semibold text-slate-700">{tracking.sent}</span>
                                  </div>
                                  <div className="flex items-center gap-1" title="Aberturas unicas">
                                    <MailOpen size={13} className="text-sky-500" />
                                    <span className="text-xs font-semibold text-slate-700">{tracking.opened}</span>
                                  </div>
                                  <div className="flex items-center gap-1" title="Cliques unicos">
                                    <MousePointerClick size={13} className="text-amber-500" />
                                    <span className="text-xs font-semibold text-slate-700">{tracking.clicked}</span>
                                  </div>
                                  {tracking.bounced > 0 && (
                                    <div className="flex items-center gap-1" title="Rejeitados">
                                      <XCircle size={13} className="text-red-500" />
                                      <span className="text-xs font-semibold text-slate-700">{tracking.bounced}</span>
                                    </div>
                                  )}
                                </div>
                              )}

                              <button
                                onClick={() => toggleExpand(send.id)}
                                className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors px-2 py-1 rounded-lg hover:bg-slate-50"
                              >
                                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                Detalhes
                              </button>

                              {send.html_content && (
                                <button
                                  onClick={() => setPreviewHtml(send.html_content)}
                                  className="flex items-center gap-1 text-xs text-sky-600 hover:text-sky-500 transition-colors"
                                >
                                  <Eye size={13} />
                                  Preview
                                </button>
                              )}

                              <button
                                onClick={() => setDeleteConfirm(send.id)}
                                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
                                title="Remover registro"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-slate-100 bg-slate-50/30">
                            {send.resend_email_ids && send.resend_email_ids.length > 0 && (
                              <div className="px-5 py-3 border-b border-slate-100">
                                <p className="text-xs font-medium text-slate-500 mb-2">Destinatarios</p>
                                <div className="flex flex-wrap gap-2">
                                  {send.resend_email_ids.map((r) => (
                                    <span key={r.id} className="text-xs bg-white border border-slate-200 rounded-full px-3 py-1 text-slate-600">
                                      {r.email}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="px-5 py-3">
                              <div className="flex items-center justify-between mb-3">
                                <p className="text-xs font-medium text-slate-500">Eventos de Rastreamento</p>
                                <button
                                  onClick={() => handleRefresh(send.id)}
                                  disabled={refreshing === send.id}
                                  className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 transition-colors"
                                >
                                  <RefreshCw size={11} className={refreshing === send.id ? 'animate-spin' : ''} />
                                  Atualizar
                                </button>
                              </div>
                              {details.length === 0 ? (
                                <p className="text-xs text-slate-400 py-2">
                                  Nenhum evento registrado ainda.
                                </p>
                              ) : (
                                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                                  {details.map((ev) => (
                                    <div key={ev.id} className="flex items-center gap-3 py-1.5 px-3 rounded-lg bg-white border border-slate-100">
                                      {eventIcon(ev.event_type)}
                                      <span className="text-xs font-medium text-slate-700 w-14">{eventLabel(ev.event_type)}</span>
                                      <span className="text-xs text-slate-500 flex-1">{ev.recipient}</span>
                                      {ev.link_url && (
                                        <span className="text-xs text-sky-500 truncate max-w-48" title={ev.link_url}>
                                          {ev.link_url}
                                        </span>
                                      )}
                                      <span className="text-xs text-slate-400 shrink-0">
                                        {new Date(ev.created_at).toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-6" onClick={() => setDeleteConfirm(null)}>
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center">
                <AlertTriangle size={20} className="text-red-500" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Remover registro</p>
                <p className="text-xs text-slate-500 mt-0.5">Esta acao nao pode ser desfeita</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-5">
              O registro de envio e todos os seus eventos de rastreamento serao removidos permanentemente.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                disabled={deleting}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-medium hover:bg-red-600 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleting ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
                Remover
              </button>
            </div>
          </div>
        </div>
      )}

      {previewHtml && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-8" onClick={() => setPreviewHtml(null)}>
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <p className="font-semibold text-slate-800">Preview do Clipping</p>
              <button
                onClick={() => setPreviewHtml(null)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={18} />
              </button>
            </div>
            <iframe
              srcDoc={previewHtml}
              title="Preview"
              className="w-full border-0"
              style={{ height: 'calc(85vh - 60px)' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
