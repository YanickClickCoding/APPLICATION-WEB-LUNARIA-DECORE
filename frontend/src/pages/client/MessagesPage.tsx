import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import ReadReceipt from '@/components/chat/ReadReceipt'
import api from '@/services/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { useChatStore } from '@/stores/useChatStore'
import { useNotificationsStore } from '@/stores/useNotificationsStore'
import type { Conversation, Message } from '@/types'
import { CONTACT } from '@/utils/contact'

const time = (d: string) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export default function MessagesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()
  const { socket, setActiveConversation, resetUnread } = useChatStore()
  const refreshNotifs = useNotificationsStore((s) => s.refresh)
  const clearMessageNotifs = useNotificationsStore((s) => s.clearMessageNotifs)
  const [conv, setConv] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [supportOnline, setSupportOnline] = useState(false)
  // ids des messages en échec d'envoi (pour proposer « réessayer »)
  const [failed, setFailed] = useState<Record<string, string>>({}) // tempId → content
  const bottomRef = useRef<HTMLDivElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Bandeau WhatsApp d'accueil (affiché quand on arrive via « Discussion »).
  const [showWaBanner, setShowWaBanner] = useState(false)

  // Pré-remplissage du champ (ex. bouton « Discussion » d'une planification) :
  // on injecte le texte proposé + on affiche le bandeau WhatsApp, puis on nettoie
  // l'URL pour ne pas les ré-appliquer.
  useEffect(() => {
    const prefill = searchParams.get('prefill')
    const wa = searchParams.get('wa')
    if (prefill || wa) {
      if (prefill) setText(prefill)
      if (wa) setShowWaBanner(true)
      const next = new URLSearchParams(searchParams)
      next.delete('prefill')
      next.delete('wa')
      setSearchParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const isNearBottom = () => {
    const el = threadRef.current
    if (!el) return true
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }
  const scrollDown = (force = false) => {
    if (!force && !isNearBottom()) return
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60)
  }

  // Récupère / crée la conversation support du client + ses messages
  useEffect(() => {
    let convId = ''
    api.post<Conversation>('/conversations', { subject: 'Conversation avec LUNARIA' })
      .then((r) => {
        setConv(r.data)
        convId = r.data._id
        // Marque la conversation lue côté serveur (REST = source de vérité) : ceci
        // marque AUSSI lue la notif cloche « Nouveau message » de cette conv
        // (markReadByDedupe). On rafraîchit ensuite la cloche pour qu'elle se vide.
        clearMessageNotifs(convId)
        api.post(`/conversations/${convId}/read`)
          .then(() => refreshNotifs())
          .catch(() => {})
        return api.get<{ data: Message[] }>(`/conversations/${convId}/messages`)
      })
      .then((r) => { setMessages(r.data.data); scrollDown() })
      .catch(() => {})
    return () => { if (convId) setActiveConversation(null) }
  }, [])

  // Rejoint la room + écoute les messages temps réel
  useEffect(() => {
    if (!socket || !conv) return
    socket.emit('join_conversation', { conversationId: conv._id })
    setActiveConversation(conv._id)
    resetUnread()

    const onNew = (m: Message) => {
      setMessages((prev) => {
        if (prev.some((x) => x._id === m._id)) return prev
        // remplace un éventuel message optimiste (temp-) correspondant
        const cleaned = prev.filter((x) => !(String(x._id).startsWith('temp-') && x.content === m.content && String(x.sender?._id) === String(m.sender?._id)))
        return [...cleaned, m]
      })
      // si le message vient de l'agent, on le marque lu (on est dans la fenêtre)
      socket.emit('mark_read', { conversationId: conv._id })
      // On lit en direct → la notif « Nouveau message » de cette conv quitte la cloche.
      clearMessageNotifs(conv._id)
      api.post(`/conversations/${conv._id}/read`).catch(() => {})
      scrollDown()
    }
    const onTyping = (d: { role?: string }) => {
      if (d.role === 'ADMIN') { setTyping(true); setTimeout(() => setTyping(false), 2500) }
    }
    // Recharge le fil depuis le serveur (fusionne avec les messages optimistes en attente)
    const reloadMessages = () => {
      api.get<{ data: Message[] }>(`/conversations/${conv._id}/messages`)
        .then((r) => {
          setMessages((prev) => {
            const pendingTemp = prev.filter((m) => String(m._id).startsWith('temp-'))
            const server = r.data.data
            // on garde les messages optimistes que le serveur ne connaît pas encore
            const stillPending = pendingTemp.filter(
              (t) => !server.some((s) => s.content === t.content && String(s.sender?._id) === String(t.sender?._id)),
            )
            return [...server, ...stillPending]
          })
        })
        .catch(() => {})
    }
    // L'agent a lu → on marque IMMÉDIATEMENT nos messages comme lus par lui
    // (mise à jour locale fiable, indépendante du timing du reload), puis on
    // resynchronise depuis le serveur.
    const onSeen = (d?: { userId?: string }) => {
      const reader = d?.userId
      if (reader && reader !== String(user?._id)) {
        setMessages((prev) =>
          prev.map((m) =>
            m.readBy?.some((id) => String(id) === reader)
              ? m
              : { ...m, readBy: [...(m.readBy ?? []), reader] },
          ),
        )
      }
      reloadMessages()
    }
    // Présence du support (au moins un admin en ligne)
    const onSupport = (d: { online: boolean }) => setSupportOnline(!!d?.online)
    // Re-rejoint la room + redemande la présence + RESYNC du fil à chaque (re)connexion.
    // Ce resync est la clé du « temps réel » : si le socket s'était déconnecté
    // (veille, réseau, onglet en arrière-plan), les messages ratés arrivent ici
    // sans avoir à rafraîchir la page manuellement.
    const onConnect = () => {
      socket.emit('join_conversation', { conversationId: conv._id })
      socket.emit('get_support_presence', (d: { online: boolean }) => setSupportOnline(!!d?.online))
      reloadMessages()
    }
    // Demande initiale de présence
    socket.emit('get_support_presence', (d: { online: boolean }) => setSupportOnline(!!d?.online))

    // Retour au premier plan (onglet réactivé) → on resynchronise le fil.
    const onVisible = () => { if (document.visibilityState === 'visible') { if (!socket.connected) socket.connect(); reloadMessages() } }

    socket.on('connect', onConnect)
    socket.on('support_presence', onSupport)
    socket.on('new_message', onNew)
    socket.on('user_typing', onTyping)
    socket.on('message_seen', onSeen)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      socket.off('connect', onConnect)
      socket.off('support_presence', onSupport)
      socket.off('new_message', onNew)
      socket.off('user_typing', onTyping)
      socket.off('message_seen', onSeen)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [socket, conv])

  // Envoi d'un contenu (avec un tempId donné, pour pouvoir réessayer un échec)
  const deliver = (content: string, tempId: string) => {
    if (!conv) return
    setFailed((f) => { const n = { ...f }; delete n[tempId]; return n })

    const reconcile = (msg?: Message | null) => {
      if (!msg || !msg._id) return
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m._id !== tempId)
        return withoutTemp.some((m) => m._id === msg._id) ? withoutTemp : [...withoutTemp, msg]
      })
    }
    const onFail = () => setFailed((f) => ({ ...f, [tempId]: content }))

    const sendViaRest = () => {
      api.post<Message>(`/conversations/${conv._id}/messages`, { content, type: 'TEXT' })
        .then((r) => reconcile(r.data))
        .catch(onFail)
    }

    if (socket?.connected) {
      let done = false
      socket.emit('send_message', { conversationId: conv._id, content }, (msg: Message) => {
        if (done) return
        done = true
        if (msg && msg._id) reconcile(msg); else onFail()
      })
      setTimeout(() => { if (!done) { done = true; sendViaRest() } }, 4000)
    } else {
      sendViaRest()
    }
  }

  const send = () => {
    if (!text.trim() || !conv) return
    const content = text.trim()
    setText('')
    const tempId = 'temp-' + Date.now()
    const optimistic = {
      _id: tempId,
      conversation: conv._id,
      sender: { _id: user?._id, firstName: user?.firstName, lastName: user?.lastName, role: user?.role },
      type: 'TEXT',
      content,
      readBy: [String(user?._id)],
      isDeleted: false,
      createdAt: new Date().toISOString(),
    } as unknown as Message
    setMessages((prev) => [...prev, optimistic])
    scrollDown(true)
    deliver(content, tempId)
  }

  // Réessaye un message en échec
  const retry = (tempId: string) => {
    const content = failed[tempId]
    if (content) deliver(content, tempId)
  }

  const onType = () => {
    if (!socket || !conv) return
    socket.emit('typing', { conversationId: conv._id })
    if (typingTimer.current) clearTimeout(typingTimer.current)
  }

  const agentName = conv?.agent ? `${conv.agent.firstName} ${conv.agent.lastName}` : 'Conseillère LUNARIA'

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '40px 24px 56px' }}>
      <div style={{ marginBottom: 18 }}>
        <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', font: 'inherit', fontSize: 14, fontWeight: 600, padding: 0, marginBottom: 12 }}>
          <Icon name="chevl" size={16} /> Retour
        </button>
        <div className="eyebrow">Messagerie</div>
        <h1 className="display" style={{ fontSize: 40, margin: '8px 0 0' }}>Discuter avec LUNARIA</h1>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', height: 600, overflow: 'hidden', boxShadow: 'var(--sh-md)' }}>
        {/* En-tête : nom de l'agent */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line-2)' }}>
          <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--coral)', fontWeight: 700 }}>
            {agentName[0]}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{agentName}</div>
            <div style={{ fontSize: 12.5, color: supportOnline ? '#2c9c5e' : 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: supportOnline ? '#3ec47a' : 'var(--muted-2)' }} />
              {supportOnline ? 'En ligne · réponse rapide' : 'Hors ligne · nous répondrons dès que possible'}
            </div>
          </div>
        </div>

        {/* Fil */}
        <div ref={threadRef} style={{ flex: 1, padding: '22px 20px', display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--ivory)', overflowY: 'auto' }}>
          {/* Bandeau d'accueil WhatsApp (via bouton « Discussion » d'un événement) :
              invite à poursuivre l'échange sur WhatsApp pour un suivi plus rapide. */}
          {showWaBanner && (
            <div style={{ alignSelf: 'stretch', background: '#e7f8ee', border: '1px solid #25D366', borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 38, height: 38, flexShrink: 0, borderRadius: '50%', background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="whatsapp" size={22} color="#fff" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f7a3d' }}>LUNARIA · Suivi événement</div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>Pour un échange plus rapide sur votre événement, continuons sur WhatsApp.</div>
              </div>
              <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ background: '#25D366', color: '#fff', flexShrink: 0, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="whatsapp" size={15} color="#fff" /> WhatsApp
              </a>
              <button type="button" onClick={() => setShowWaBanner(false)} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexShrink: 0 }}>
                <Icon name="close" size={16} color="var(--muted)" />
              </button>
            </div>
          )}
          {messages.length === 0 && !showWaBanner && (
            <div style={{ textAlign: 'center', color: 'var(--muted-2)', fontSize: 13.5, margin: 'auto' }}>
              Envoyez un message, notre équipe vous répond rapidement ✨
            </div>
          )}
          {messages.map((m) => {
            const mine = m.sender?.role !== 'ADMIN'
            return (
              <div key={m._id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '74%' }}>
                {!mine && <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 3, marginLeft: 4 }}>{m.sender?.firstName} {m.sender?.lastName}</div>}
                <div style={{
                  background: mine ? 'var(--coral)' : 'var(--paper)', color: mine ? '#fff' : 'var(--ink)',
                  border: mine ? 'none' : '1px solid var(--line-2)', borderRadius: 16,
                  borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4,
                  padding: '8px 12px 6px', fontSize: 14.5, lineHeight: 1.5, boxShadow: 'var(--sh-sm)' }}>
                  <span>{m.content}</span>
                  {/* Heure + accusé de lecture, groupés en bas à droite DANS la bulle (façon WhatsApp) */}
                  <span style={{ float: 'right', display: 'inline-flex', alignItems: 'center', gap: 4, margin: '6px 0 -1px 10px', fontSize: 10.5, color: mine ? 'rgba(255,255,255,0.75)' : 'var(--muted-2)', userSelect: 'none' }}>
                    {time(m.createdAt)}
                    {mine && !failed[m._id] && (
                      String(m._id).startsWith('temp-')
                        ? <ReadReceipt status="sending" onColor />
                        : <ReadReceipt status={m.readBy?.some((id) => String(id) !== String(user?._id)) ? 'read' : 'sent'} onColor />
                    )}
                  </span>
                </div>
                {mine && failed[m._id] && (
                  <div style={{ fontSize: 10.5, marginTop: 3, textAlign: 'right' }}>
                    <span style={{ color: 'var(--coral-deep)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      Échec
                      <button type="button" onClick={() => retry(m._id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--coral)', fontWeight: 700, textDecoration: 'underline', padding: 0, fontSize: 10.5 }}>Réessayer</button>
                    </span>
                  </div>
                )}
              </div>
            )
          })}
          {typing && (
            <div style={{ alignSelf: 'flex-start', background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 16, padding: '12px 16px', display: 'flex', gap: 4 }}>
              {[0, 1, 2].map((i) => <span key={i} className="lun-typing-dot" style={{ animationDelay: `${i * 0.15}s` }} />)}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Saisie */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderTop: '1px solid var(--line-2)' }}>
          <input
            value={text}
            onChange={(e) => { setText(e.target.value); onType() }}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
            placeholder="Écrivez un message…"
            style={{ flex: 1, padding: '12px 18px', borderRadius: 'var(--r-pill)', background: 'var(--ivory)', border: '1px solid var(--line)', fontSize: 14, outline: 'none' }}
          />
          <button onClick={send} disabled={!text.trim()}
            style={{ width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'var(--coral)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: text.trim() ? 1 : .5 }}>
            <Icon name="send" size={18} color="#fff" />
          </button>
        </div>
      </div>

      <style>{`
        .lun-typing-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted-2); display: inline-block; animation: lunBlink 1s infinite; }
        @keyframes lunBlink { 0%,100% { opacity: .3; transform: translateY(0) } 50% { opacity: 1; transform: translateY(-3px) } }
      `}</style>
    </div>
  )
}
