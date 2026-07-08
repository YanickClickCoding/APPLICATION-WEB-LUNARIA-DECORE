import { useEffect, useRef, useState } from 'react'
import Icon from '@/components/ui/Icon'
import ReadReceipt from '@/components/chat/ReadReceipt'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import api from '@/services/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { useChatStore } from '@/stores/useChatStore'
import { useChatPresenceStore } from '@/stores/useChatPresenceStore'
import { useToastStore } from '@/stores/useToastStore'
import { useNotificationsStore } from '@/stores/useNotificationsStore'
import type { Conversation, Message } from '@/types'

const time = (d: string) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })


export default function AdminMessages() {
  const { user } = useAuthStore()
  const { socket, setActiveConversation, resetUnread } = useChatStore()
  const { onlineMap, setOnline } = useChatPresenceStore()
  const toast = useToastStore()
  const refreshNotifs = useNotificationsStore((s) => s.refresh)
  const clearMessageNotifs = useNotificationsStore((s) => s.clearMessageNotifs)

  const [convs, setConvs] = useState<Conversation[]>([])
  const [active, setActive] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const typingHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)

  // Vrai si l'utilisateur est (quasi) en bas du fil → on peut auto-scroller sans le déranger
  const isNearBottom = () => {
    const el = threadRef.current
    if (!el) return true
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }
  // force=true : toujours scroller (ex. message qu'on vient d'envoyer)
  const scrollDown = (force = false) => {
    if (!force && !isNearBottom()) return
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60)
  }

  // Réf de l'id actif, lisible dans les closures (polling, timeouts, events socket)
  const activeIdRef = useRef<string | null>(null)
  useEffect(() => { activeIdRef.current = active?._id ?? null }, [active])

  const loadConvs = () =>
    api.get<Conversation[]>('/conversations')
      .then((r) => {
        // La conversation ouverte ne doit jamais afficher de non-lu (on la lit en direct)
        const list = r.data.map((c) => (c._id === activeIdRef.current ? { ...c, adminUnread: 0 } : c))
        setConvs(list)
      })
      .catch(() => {})

  useEffect(() => {
    loadConvs(); resetUnread()
    // En quittant la page Messages, on oublie la conversation active : sinon un
    // nouveau message dans cette conv ne serait pas compté dans la pastille (le
    // store ignore l'incrément quand on est « dans » la conversation active).
    return () => { setActiveConversation(null) }
  }, [])

  // Présence initiale : récupère la liste des utilisateurs déjà connectés
  useEffect(() => {
    if (!socket) return
    const seed = () => socket.emit('get_online_users', (ids: string[]) => {
      ;(ids ?? []).forEach((id) => setOnline(id, true))
    })
    if (socket.connected) seed()
    socket.on('connect', seed)
    return () => { socket.off('connect', seed) }
  }, [socket, setOnline])

  // Ouvre une conversation
  const open = async (c: Conversation) => {
    setActive(c)
    setActiveConversation(c._id)
    setTyping(false)
    // Optimiste : on efface tout de suite le badge non-lu de cette conv
    setConvs((prev) => prev.map((x) => (x._id === c._id ? { ...x, adminUnread: 0 } : x)))
    api.get<{ data: Message[] }>(`/conversations/${c._id}/messages`).then((r) => { setMessages(r.data.data); scrollDown() })
    socket?.emit('join_conversation', { conversationId: c._id })
    socket?.emit('mark_read', { conversationId: c._id })
    // Marque la conversation comme lue (REST = source de vérité). On ATTEND la
    // confirmation serveur AVANT de recharger la liste : sinon un loadConvs
    // concurrent (déclenché par un message_notification) pouvait relire l'ancien
    // compteur non nul → la pastille « revenait » une fraction de seconde.
    // Retire tout de suite la notif « Nouveau message » de cette conv (affichage).
    clearMessageNotifs(c._id)
    try {
      await api.post(`/conversations/${c._id}/read`)
      // La notif cloche est marquée lue côté serveur (markReadByDedupe) → refresh
      // pour rester aligné avec la base.
      refreshNotifs()
    } catch {
      /* on recharge quand même : le reset optimiste + activeIdRef couvrent l'affichage */
    }
    loadConvs()
  }

  // ─── Menu contextuel (clic droit) pour supprimer une conversation ──────────
  const [menu, setMenu] = useState<{ x: number; y: number; conv: Conversation } | null>(null)

  // Clic droit sur une conversation → ouvre le menu à la position du curseur.
  const openMenu = (e: React.MouseEvent, c: Conversation) => {
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, conv: c })
  }

  // Ferme le menu dès qu'on clique ailleurs, qu'on scrolle ou qu'on appuie sur Échap.
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  // Conversation en attente de confirmation de suppression (modale LUNARIA).
  const [confirmConv, setConfirmConv] = useState<Conversation | null>(null)

  // Clic droit → « Supprimer » : ouvre la modale de confirmation.
  const askDelete = (c: Conversation) => {
    setMenu(null)
    setConfirmConv(c)
  }

  // Suppression réelle (après confirmation dans la modale).
  const doDelete = async () => {
    const c = confirmConv
    if (!c) return
    setConfirmConv(null)
    try {
      await api.delete(`/conversations/${c._id}`)
      setConvs((prev) => prev.filter((x) => x._id !== c._id))
      // Si c'était la conversation ouverte, on referme le panneau de chat.
      if (activeIdRef.current === c._id) {
        setActive(null)
        setActiveConversation(null)
        setMessages([])
      }
      toast.success('Conversation supprimée')
    } catch {
      toast.error('Erreur', 'La suppression a échoué. Réessayez.')
    }
  }

  // Temps réel
  useEffect(() => {
    if (!socket) return

    const onPresence = (d: { userId: string; isOnline: boolean }) => {
      setOnline(d.userId, d.isOnline)
    }

    // Le client tape → on affiche les trois pointillés (auto-masqués après 2,5 s
    // sans nouvel event). On ne réagit qu'au rôle CLIENT (pas à nos propres events)
    // ET uniquement si la frappe concerne la conversation OUVERTE — sinon l'admin
    // voyait les pointillés d'une autre discussion pendant qu'il en lisait une autre.
    const onTyping = (d: { role?: string; conversationId?: string }) => {
      if (d?.role === 'ADMIN') return
      if (!activeIdRef.current || d?.conversationId !== activeIdRef.current) return
      setTyping(true)
      if (typingHideTimer.current) clearTimeout(typingHideTimer.current)
      typingHideTimer.current = setTimeout(() => setTyping(false), 2500)
    }

    const onNew = (m: Message) => {
      // Un message vient d'arriver → la personne a fini de taper.
      setTyping(false)
      if (active && m.conversation === active._id) {
        setMessages((prev) => {
          if (prev.some((x) => x._id === m._id)) return prev
          const cleaned = prev.filter((x) => !(String(x._id).startsWith('temp-') && x.content === m.content && String(x.sender?._id) === String(m.sender?._id)))
          return [...cleaned, m]
        })
        socket.emit('mark_read', { conversationId: active._id })
        // On lit en direct → la notif « Nouveau message » de cette conv quitte la cloche.
        clearMessageNotifs(active._id)
        api.post(`/conversations/${active._id}/read`).catch(() => {})
        scrollDown()
      }
      loadConvs()
    }

    // Notification globale : arrive à TOUS les admins, même hors de la room de la conv.
    // Si elle concerne la conversation ouverte, on recharge ses messages → affichage auto.
    const onNotif = (n: { conversationId: string }) => {
      if (active && n?.conversationId === active._id) {
        // Conv ouverte → on lit en direct : recharge + re-marque lu (pas d'incrémentation)
        api.get<{ data: Message[] }>(`/conversations/${active._id}/messages`)
          .then((r) => { setMessages(r.data.data); scrollDown() })
          .catch(() => {})
        socket.emit('mark_read', { conversationId: active._id })
        api.post(`/conversations/${active._id}/read`).catch(() => {})
      }
      loadConvs()
    }

    const onMessageSeen = () => {
      // on recharge pour refléter readBy
      if (active) {
        api.get<{ data: Message[] }>(`/conversations/${active._id}/messages`).then((r) => setMessages(r.data.data)).catch(() => {})
      }
    }

    // Resynchronise le fil de la conv ouverte + la liste (après coupure réseau,
    // reconnexion, ou retour de l'onglet au premier plan). C'est ce qui évite de
    // devoir rafraîchir / changer de menu pour voir les nouveaux messages.
    const resync = () => {
      loadConvs()
      if (activeIdRef.current) {
        api.get<{ data: Message[] }>(`/conversations/${activeIdRef.current}/messages`)
          .then((r) => { setMessages(r.data.data); scrollDown() })
          .catch(() => {})
      }
    }

    // À chaque (re)connexion du socket, on rejoint la room de la conv ouverte
    // pour continuer à recevoir new_message après une coupure réseau / reconnexion.
    const onConnect = () => {
      if (activeIdRef.current) socket.emit('join_conversation', { conversationId: activeIdRef.current })
      resync()
    }
    const onVisible = () => { if (document.visibilityState === 'visible') { if (!socket.connected) socket.connect(); resync() } }

    socket.on('connect', onConnect)
    socket.on('user_presence', onPresence)
    socket.on('user_typing', onTyping)
    socket.on('new_message', onNew)
    socket.on('message_notification', onNotif)
    socket.on('message_seen', onMessageSeen)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      socket.off('connect', onConnect)
      socket.off('user_presence', onPresence)
      socket.off('user_typing', onTyping)
      socket.off('new_message', onNew)
      socket.off('message_notification', onNotif)
      socket.off('message_seen', onMessageSeen)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [socket, active])

  const send = () => {
    if (!text.trim() || !active) return
    const content = text.trim()
    setText('')
    // 1) Affichage OPTIMISTE immédiat
    const tempId = 'temp-' + Date.now()
    const optimistic = {
      _id: tempId,
      conversation: active._id,
      sender: { _id: user?._id, firstName: user?.firstName, lastName: user?.lastName, role: user?.role },
      type: 'TEXT',
      content,
      readBy: [String(user?._id)],
      isDeleted: false,
      createdAt: new Date().toISOString(),
    } as unknown as Message
    setMessages((prev) => [...prev, optimistic])
    scrollDown(true)
    // 2) Source de vérité: REST (persiste côté backend)
    api.post<Message>(
      `/conversations/${active._id}/messages`,
      { content, type: 'TEXT' },
    )
      .then((r) => {
        const saved = r.data
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m._id !== tempId)
          if (withoutTemp.some((m) => m._id === saved._id)) return withoutTemp
          return [...withoutTemp, saved]
        })
      })
      .catch(() => {
        // si l'envoi REST échoue, on retire le temp pour éviter le ghost
        setMessages((prev) => prev.filter((m) => m._id !== tempId))
      })
  }

  const clientName = (c: Conversation) => c.client ? `${c.client.firstName} ${c.client.lastName}` : 'Client'

  return (
    <div className="lun-msg-wrap">
      <div className={`lun-msg-grid${active ? ' has-active' : ''}`}>
        {/* Liste conversations */}
        <aside className="lun-msg-list" style={{ borderRight: '1px solid var(--line-2)', display: 'flex', flexDirection: 'column', background: 'var(--paper)' }}>
          <div style={{ padding: '20px 22px', borderBottom: '1px solid var(--line-2)' }}>
            <h1 className="display" style={{ fontSize: 28, margin: 0 }}>Messages</h1>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>{convs.length} conversation{convs.length > 1 ? 's' : ''}</div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {convs.length === 0 && (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--muted-2)', fontSize: 13.5 }}>Aucune conversation pour le moment.</div>
            )}
            {convs.map((c) => (
              <button key={c._id} onClick={() => open(c)} onContextMenu={(e) => openMenu(e, c)}
                style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 12, alignItems: 'center', padding: '14px 18px',
                  border: 'none', borderBottom: '1px solid var(--line-2)', cursor: 'pointer',
                  background: active?._id === c._id ? 'var(--coral-soft)' : 'transparent' }}>
                <div style={{ width: 42, height: 42, borderRadius: '50%', background: 'var(--night)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0, position: 'relative' }}>
                  {clientName(c)[0]}
                  <span style={{
                    position: 'absolute', bottom: -1, right: -1, width: 12, height: 12, borderRadius: '50%',
                    background: (c.client?._id && onlineMap[String(c.client._id)]) ? '#3ec47a' : 'var(--muted-2)',
                    boxShadow: '0 0 0 2px var(--paper)',
                  }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{clientName(c)}</span>
                    {c.adminUnread > 0 && (
                      <span style={{ background: 'var(--coral)', color: '#fff', fontSize: 10.5, fontWeight: 700, minWidth: 18, height: 18, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px', flexShrink: 0 }}>
                        {c.adminUnread}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                    {c.lastMessage?.content ?? 'Nouvelle conversation'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Panneau de chat */}
        <section className="lun-msg-chat" style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--ivory)' }}>
          {!active ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--muted-2)' }}>
              <Icon name="chat" size={48} color="var(--line)" />
              <div style={{ marginTop: 12, fontSize: 14 }}>Sélectionnez une conversation</div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 24px', borderBottom: '1px solid var(--line-2)', background: 'var(--paper)' }}>
                <button type="button" className="lun-msg-back" aria-label="Retour aux conversations" onClick={() => setActive(null)}
                  style={{ display: 'none', background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginRight: -4 }}>
                  <Icon name="chevl" size={22} color="var(--ink)" />
                </button>
                <div style={{ width: 42, height: 42, borderRadius: '50%', background: 'var(--night)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, position: 'relative' }}>
                  {clientName(active)[0]}
                  <span
                    style={{
                      position: 'absolute',
                      bottom: -2,
                      right: -2,
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: (active.client?._id && onlineMap[String(active.client._id)]) ? '#3ec47a' : 'var(--muted-2)',
                      boxShadow: '0 0 0 2px var(--paper)',
                    }}
                    aria-label="Présence"
                  />
                </div>
                {(() => {
                  const online = !!(active.client?._id && onlineMap[String(active.client._id)])
                  return (
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>{clientName(active)}</div>
                      <div style={{ fontSize: 12.5, color: online ? '#2c9c5e' : 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: online ? '#3ec47a' : 'var(--muted-2)' }} />
                        {online ? 'En ligne' : (active.client?.phone ?? 'Hors ligne')}
                      </div>
                    </div>
                  )
                })()}
              </div>


              <div ref={threadRef} style={{ flex: 1, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
                {messages.map((m) => {
                  const mine = m.sender?.role === 'ADMIN'
                  // « Vu » UNIQUEMENT si le destinataire (le client) a ouvert/lu le message
                  const seenByClient = !!(active?.client?._id && (m.readBy ?? []).some((id) => String(id) === String(active.client!._id)))
                  return (
                    <div key={m._id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '70%' }}>
                      {!mine && <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 3, marginLeft: 4 }}>{m.sender?.firstName}</div>}
                      <div style={{ background: mine ? 'var(--coral)' : 'var(--paper)', color: mine ? '#fff' : 'var(--ink)',
                        border: mine ? 'none' : '1px solid var(--line-2)', borderRadius: 16,
                        borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4,
                        padding: '8px 12px 6px', fontSize: 14.5, lineHeight: 1.5, boxShadow: 'var(--sh-sm)' }}>
                        <span>{m.content}</span>
                        {/* Heure + accusé de lecture, groupés en bas à droite DANS la bulle (façon WhatsApp) */}
                        <span style={{ float: 'right', display: 'inline-flex', alignItems: 'center', gap: 4, margin: '6px 0 -1px 10px', fontSize: 10.5, color: mine ? 'rgba(255,255,255,0.75)' : 'var(--muted-2)', userSelect: 'none' }}>
                          {time(m.createdAt)}
                          {mine && (
                            String(m._id).startsWith('temp-')
                              ? <ReadReceipt status="sending" onColor />
                              : <ReadReceipt status={seenByClient ? 'read' : 'sent'} onColor />
                          )}
                        </span>
                      </div>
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

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 22px', borderTop: '1px solid var(--line-2)', background: 'var(--paper)' }}>
                <input value={text} onChange={(e) => { setText(e.target.value); socket?.emit('typing', { conversationId: active._id }) }}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
                  aria-label={`Répondre à ${clientName(active)}`}
                  placeholder={`Répondre à ${clientName(active)}…`}
                  style={{ flex: 1, padding: '12px 18px', borderRadius: 'var(--r-pill)', background: 'var(--ivory)', border: '1px solid var(--line)', fontSize: 14, outline: 'none' }} />
                <button onClick={send} disabled={!text.trim()} aria-label="Envoyer le message"
                  style={{ width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'var(--coral)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: text.trim() ? 'pointer' : 'not-allowed', opacity: text.trim() ? 1 : .5 }}>
                  <Icon name="send" size={18} color="#fff" />
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Menu contextuel (clic droit sur une conversation) */}
      {menu && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: Math.min(menu.y, window.innerHeight - 60),
            left: Math.min(menu.x, window.innerWidth - 240),
            zIndex: 1000,
            background: 'var(--paper)',
            border: '1px solid var(--line-2)',
            borderRadius: 12,
            boxShadow: 'var(--sh-md)',
            padding: 6,
            minWidth: 220,
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => askDelete(menu.conv)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 12px', border: 'none', background: 'transparent',
              cursor: 'pointer', borderRadius: 8, color: 'var(--coral-deep)',
              fontSize: 14, fontWeight: 600, textAlign: 'left',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--coral-soft)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <Icon name="trash" size={16} color="var(--coral-deep)" />
            Supprimer la conversation
          </button>
        </div>
      )}

      {/* Modale de confirmation de suppression (remplace le confirm() natif) */}
      <ConfirmDialog
        open={!!confirmConv}
        danger
        icon="trash"
        title="Supprimer la conversation ?"
        message={confirmConv ? `La conversation avec ${clientName(confirmConv)} et tous ses messages seront définitivement effacés. Cette action est irréversible.` : ''}
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        onConfirm={doDelete}
        onCancel={() => setConfirmConv(null)}
      />

      <style>{`
        .lun-typing-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted-2); display: inline-block; animation: lunBlink 1s infinite; }
        @keyframes lunBlink { 0%,100% { opacity: .3; transform: translateY(0) } 50% { opacity: 1; transform: translateY(-3px) } }
      `}</style>
    </div>
  )
}
