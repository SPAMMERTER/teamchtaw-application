"use client";
import { DeleteContent } from "@/components/delete-content";
import { useEffect, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowDown,
  Search,
  Send,
  ImagePlus,
  Users,
  ArrowUpRight,
  MessageCircle,
  Hash,
  Plus,
} from "lucide-react";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { Avatar, Empty, attempt } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { PollCreationMenu } from "@/components/polls/poll-creation-menu";
import { PollCard } from "@/components/polls/poll-card";
import { SessionEditor } from "@/components/polls/session-editor";
import { PublishDialog } from "./publish-dialogs";
import { PrivateImage } from "@/components/private-image";
import { GroupMembers } from "./group-members";
import { AddGroupMembers } from "./add-group-members";
import { GroupEditor } from "@/components/groups/group-editor";
import { AvailableGroups } from "@/components/groups/available-groups";
import { StudentHome } from "@/components/student-home";
import { SharedMoments } from "./shared-media";
import { MediaViewer } from "./media-viewer";
import type { SharedMedia } from "@/services/media.service";
import { MentionInput } from "./mention-input";
import { MessageText } from "./message-text";
import { useConversationScroll } from "@/hooks/use-conversation-scroll";
import scrollStyles from "./chat-scroll.module.css";
import { canDeleteMessage } from "@/features/message-permissions";
export function ChatScreen({ groupId, focusMessage, focusPoll }: { groupId?: string; focusMessage?: string; focusPoll?: string }) {
  const store = useCommunity();
  const { t, locale, error } = useCopy();
  const router = useRouter();
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [addingGroupId, setAddingGroupId] = useState<string | null>(null);
  const user = store.users.find((u) => u.id === store.session?.userId);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<{ groupId?: string; text: string; mentionIds: string[] }>({ text: "", mentionIds: [] });
  const text = draft.groupId === groupId ? draft.text : "";
  const mentionIds = draft.groupId === groupId ? draft.mentionIds : [];
  const [publish, setPublish] = useState<"photo" | "poll" | "session" | null>(null);
  const [photo, setPhoto] = useState<SharedMedia | null>(null);
  const [info, setInfo] = useState(false);
  const [sending, setSending] = useState(false);
  const [messageMenu, setMessageMenu] = useState<string | null>(null);
  const openMessageActions = (event: MouseEvent<HTMLElement>, id: string) => {
    const message = store.messages.find(message => message.id === id);
    if (!message || !canDeleteMessage(user, message) || (event.target as Element).closest("button, a, input, textarea, select, summary, [role=button], [role=menu], [data-message-actions]")) return;
    if (event.type === "contextmenu") event.preventDefault();
    setMessageMenu(id);
  };
  const groups = store.groups.filter(
    (g) => user?.role === "ADMIN" || g.memberIds.includes(user?.id ?? ""),
  );
  const group = groups.find((g) => g.id === groupId);
  const messages = store.messages.filter((m) => m.groupId === group?.id);
  const history = groupId ? store.history[groupId] : undefined;
  const loadHistory = store.loadHistory;
  useEffect(() => {
    if (groupId) void loadHistory(groupId);
  }, [groupId, loadHistory]);
  const targetMessage = messages.find((message) => message.id === focusMessage || (!!focusPoll && message.pollId === focusPoll))?.id;
  const { viewport: chatViewportRef, content: chatContentRef, unread: unreadCount, latest: showLatest, older: loadOlderMessages } = useConversationScroll({ groupId: group?.id, ownerId: user?.principalAdminId ?? user?.id, messages,
    loaded: history?.loaded ?? false, loading: history?.loading ?? false, hasOlder: Boolean(history?.nextCursor),
    loadOlder: () => groupId ? loadHistory(groupId, true) : Promise.resolve(),
    focusRequested: Boolean(focusMessage || focusPoll), targetId: targetMessage });
  useEffect(() => {
    if (!focusMessage && !focusPoll) return;
    if (targetMessage) return;
    if (groupId && history?.loaded && !history.loading && !history.error && history.nextCursor) void loadHistory(groupId, true);
  }, [focusMessage, focusPoll, targetMessage, groupId, history, loadHistory]);
  if (!user) return null;
  const studentHome = user.role === "USER" && !groupId;
  const content = (
    <div className={`chat-layout ${groupId ? "has-conversation" : ""}`}>
      <aside className="conversation-list">
        <div className="conversation-title">
          {!studentHome && <>
          <span className="eyebrow">{t("ON GARDE LE LIEN")}</span>
          <div className="row between">
            <h1>{t("Conversations")}<span className="title-dot">.</span>
            </h1>
            <span className="count-badge">{groups.length}</span>
          </div>
          <p className="small muted">{t("Votre dose quotidienne d’esprit d’équipe.")}</p>
          </>}
          {user.role === "ADMIN" && (
            <Button className="conversation-create-group" onClick={() => setCreatingGroup(true)}>
              <Plus size={17} aria-hidden="true" /> {t("Créer un groupe")}
            </Button>
          )}
          <label className="search-box">
            <Search size={17} />
            <input
              aria-label={t("Rechercher un groupe")}
              placeholder={t("Rechercher une conversation")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <div className="list-caption">
          {t("VOS GROUPES")} <span>{groups.length}</span>
        </div>
        <div className="group-list">
          {user.role === "USER" && store.loading && <p role="status" className="panel muted">{t("Chargement…")}</p>}
          {user.role === "USER" && store.syncErrors.groups && <div role="alert" className="panel"><p>{error(store.syncErrors.groups)}</p><Button variant="secondary" onClick={() => void store.sync()}>{t("Réessayer")}</Button></div>}
          {groups
            .filter((g) => g.name.toLowerCase().includes(search.toLowerCase()))
            .map((g) => {
              const latest = store.messages.filter((m) => m.groupId === g.id).at(-1);
              return (
                <Link
                  key={g.id}
                  href={`/app/groups/${g.id}`}
                  className={`group-item ${groupId === g.id ? "selected" : ""}`}
                >
                  <Avatar group={g} />
                  <div className="group-preview">
                    <div className="row between">
                      <strong>{g.isGeneral ? "Team Chtaw" : g.name}</strong>
                      <span className="tiny">
                        {latest
                          ? new Date(latest.createdAt).toLocaleTimeString(locale, {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : ""}
                      </span>
                    </div>
                    <span className="group-subtitle">
                      {g.isGeneral
                        ? t("# Général · Toute la communauté")
                        : t("{count} membres · Groupe privé", { count: g.memberIds.length })}
                    </span>
                    <p>
                      {latest?.kind === "poll"
                        ? t("📊 Un nouveau sondage vous attend")
                        : latest?.kind === "photo"
                          ? t("📷 Un moment partagé avec la team")
                          : latest?.text || t("Ouvrir la conversation")}
                    </p>
                  </div>
                </Link>
              );
            })}
          {!(user.role === "USER" && (store.loading || store.syncErrors.groups)) && !groups.some((g) => g.name.toLowerCase().includes(search.toLowerCase())) && (
            <Empty title={t("Aucun groupe trouvé")}>{t("Essayez un autre nom.")}</Empty>
          )}
          {user.role !== "USER" && <AvailableGroups />}
        </div>
        <div className="local-note">
          <span className="live-dot" />{" "}
          {store.connection === "online"
            ? t("Connecté à la team")
            : store.connection === "connecting"
              ? t("Connexion en cours…")
              : t("Connexion interrompue · Reconnexion automatique")}
        </div>
      </aside>
      {group ? (
        <motion.section
          key={group.id}
          initial={false}
          animate={{ opacity: 1 }}
          className="conversation"
        >
          <header className="chat-header">
            <Link
              className="mobile-back icon-button"
              href="/app"
              aria-label={t("Retour aux conversations")}
            >
              <ArrowLeft size={21} />
            </Link>
            <Avatar group={group} />
            <div className="chat-heading">
              <h2>{group.name}</h2>
              <span>
                <span className="live-dot" />
                {t("{count} membres", { count: group.memberIds.length })} ·{" "}
                {group.isGeneral ? t("Le cœur de la communauté") : t("Groupe privé")}
              </span>
            </div>
            <button
              className="icon-button"
              aria-label={t("Voir les membres")}
              title={t("Voir les membres du groupe")}
              onClick={() => {
                setInfo(true);
                void store.loadHistory(group.id);
              }}
            >
              <Users size={20} />
            </button>
            {user.role === "ADMIN" && !group.isGeneral && (
              <button
                className="icon-button"
                aria-label={t("Ajouter des membres au groupe")}
                title={t("Ajouter des membres au groupe")}
                onClick={() => {
                  setAddingGroupId(group.id);
                  void store.sync();
                }}
              >
                <Plus size={20} aria-hidden="true" />
              </button>
            )}
          </header>
          {addingGroupId === group.id && user.role === "ADMIN" && !group.isGeneral && (
            <AddGroupMembers key={group.id} group={group} close={() => setAddingGroupId(null)} />
          )}
          <div className="chat-banner">
            <Hash size={14} />
            <span>{t("Un espace pour partager, se motiver et avancer ensemble.")}</span>
          </div>
          <div className={`messages ${scrollStyles.viewport}`} ref={chatViewportRef} aria-label={t("Messages de la conversation")}>
            <div className={scrollStyles.content} ref={chatContentRef}>
            {history?.nextCursor && (
              <Button
                variant="secondary"
                disabled={history.loading}
                onClick={() => void loadOlderMessages()}
              >{t("Charger les messages précédents")}</Button>
            )}
            {history?.loading && !history.loaded && (
              <div className="skeleton" aria-label={t("Chargement des messages")} />
            )}
            {history?.error && (
              <div role="alert">
                <p>{error(history.error)}</p>
                <Button onClick={() => void store.loadHistory(group.id)}>{t("Réessayer")}</Button>
              </div>
            )}
            {messages.map((m, index) => {
              if (m.kind === "system")
                return (
                  <div className="system-message" key={m.id} id={"message-" + m.id} data-message-id={m.id} onClick={(event) => openMessageActions(event, m.id)} onContextMenu={(event) => openMessageActions(event, m.id)}>
                    <span>
                      {new Date(m.createdAt).toLocaleDateString(locale, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                    <p><MessageText text={m.text} /></p>
                    <DeleteContent message={m} menuOpen={messageMenu === m.id} onMenuOpenChange={(open) => setMessageMenu(open ? m.id : null)} />
                  </div>
                );
              const sender =
                m.author ??
                store.people.find((u) => u.id === m.authorId) ??
                store.users.find((u) => u.id === m.authorId);
              const mine = m.authorId === user.id;
              const grouped =
                messages[index - 1]?.authorId === m.authorId &&
                messages[index - 1]?.kind !== "system" &&
                new Date(m.createdAt).getTime() -
                  new Date(messages[index - 1].createdAt).getTime() <
                  300000;
              const poll = m.poll ?? store.polls.find((p) => p.id === m.pollId);
              return (
                <div
                  key={m.id}
                  id={"message-" + m.id}
                  data-message-id={m.id}
                  className={`message-row ${mine ? "mine" : ""} ${grouped ? "grouped" : ""} ${targetMessage === m.id ? scrollStyles.focused : ""}`}
                  data-focused-message={targetMessage === m.id || undefined}
                >
                  {!mine && !grouped && <Avatar user={sender} size="small-avatar" />}
                  <div className="message-body">
                    {!grouped && (
                      <div className="sender">
                        {mine ? t("Vous") : (sender?.firstName ?? t("Membre"))}{" "}
                        {sender?.role === "ADMIN" && <span>COACH</span>}
                      </div>
                    )}
                    <div className={`bubble ${m.kind === "poll" ? "poll-bubble" : ""}`} onClick={(event) => openMessageActions(event, m.id)} onContextMenu={(event) => openMessageActions(event, m.id)}>
                      {m.kind === "photo" && (
                        <button
                          className={`photo-button ${scrollStyles.photo}`}
                          onClick={() => { if (m.photoUrl) setPhoto({ groupId: group.id, id: m.id, mediaId: m.photoUrl.split("/").at(-1)!, originalUrl: m.photoUrl, thumbnailUrl: m.photoUrl + "/thumbnail", createdAt: m.createdAt, width: 0, height: 0, sender: store.people.find(person => person.id === m.authorId) }); }}
                          aria-label={t("Agrandir la photo")}
                        >
                          <PrivateImage
                            src={m.photoUrl ? `${m.photoUrl}/thumbnail` : undefined}
                            loading="lazy"
                            alt={m.text || t("Photo partagée par l’administrateur")}
                          />
                        </button>
                      )}
                      {m.text && <p><MessageText text={m.text} /></p>}
                      {poll && <PollCard poll={poll} hideDeleteAction={user.role === "ADMIN"} />}
                      <div className="message-footer">
                      <time dateTime={m.createdAt}>
                        {new Date(m.createdAt).toLocaleTimeString(locale, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {mine && <span> ✓✓</span>}
                      </time>
                      <DeleteContent message={m} poll={user.role === "ADMIN" ? poll : undefined} menuOpen={messageMenu === m.id} onMenuOpenChange={(open) => setMessageMenu(open ? m.id : null)} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {!messages.length && history?.loaded && (
              <Empty title={t("La conversation commence avec vous")}>{t("Envoyez un premier message à la team.")}</Empty>
            )}
            </div>
          </div>
          {unreadCount > 0 && <Button className={scrollStyles.jump} onClick={showLatest} aria-live="polite"><ArrowDown size={16} aria-hidden="true" />{t(unreadCount === 1 ? "{count} nouveau message" : "{count} nouveaux messages", { count: unreadCount })}</Button>}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (sending) return;
              setSending(true);
              void attempt(async () => {
                await store.post(group.id, text.trim(), mentionIds);
                showLatest();
                setDraft(current => current.groupId === group.id && current.text === text ? { ...current, text: "", mentionIds: [] } : current);
              }).finally(() => setSending(false));
            }}
          >
            {user.role === "ADMIN" && (
              <>
                <button
                  type="button"
                  className="icon-button"
                  title="Publier une photo"
                  aria-label="Publier une photo"
                  onClick={() => setPublish("photo")}
                >
                  <ImagePlus size={21} />
                </button>
              </>
            )}
            {(user.role === "ADMIN" || user.role === "COLLABORATOR") && <PollCreationMenu key={`poll-create-${group.id}`} role={user.role} onChoose={setPublish} />}
            <MentionInput key={group.id} value={text}
              members={store.people.filter(member => group.memberIds.includes(member.id))}
              loading={history?.loading} retry={history?.error ? () => void store.loadHistory(group.id) : undefined}
              onChange={(value, ids) => setDraft({ groupId: group.id, text: value, mentionIds: ids })} />
            <Button
              size="icon"
              type="submit"
              disabled={!text.trim() || sending}
              aria-label={t("Envoyer le message")}
            >
              <Send size={19} />
            </Button>
          </form>
          <div className="composer-note">{t("Un peu de respect, beaucoup d’esprit d’équipe. ✨")}</div>
          {publish && publish !== "session" && user.role === "ADMIN" && (
            <PublishDialog kind={publish} groupId={group.id} onClose={() => setPublish(null)} />
          )}
          {publish === "session" && (user.role === "ADMIN" || user.role === "COLLABORATOR") && (
            <SessionEditor key={group.id} groupId={group.id} votesOnly close={() => setPublish(null)} />
          )}
          <Modal open={info} onClose={() => setInfo(false)} title={group.name}>
            <p className="muted">{group.description}</p>
            <GroupMembers key={group.id} group={group} />
            <SharedMoments key={`media-${group.id}`} groupId={group.id} name={group.name} />
            {user.role === "ADMIN" && (
              <Button asChild>
                <Link href={`/admin/groups/${group.id}`}>
                  Gérer ce groupe
                  <ArrowUpRight size={16} />
                </Link>
              </Button>
            )}
          </Modal>
        </motion.section>
      ) : (
        <div className={`conversation-placeholder ${groupId ? "group-unavailable" : ""}`}>
          <div className="welcome-symbol">
            <MessageCircle size={54} />
          </div>
          <span className="eyebrow">{t("VOTRE COMMUNAUTÉ, AU MÊME ENDROIT")}</span>
          <h2>{t("On a tant de choses à se partager.")}</h2>
          <p>{t("Sélectionnez un groupe et rejoignez la conversation. La team n’attend que vous.")}</p>
          <Button asChild>
            <Link
              href={
                groups.find((g) => g.isGeneral)
                  ? `/app/groups/${groups.find((g) => g.isGeneral)!.id}`
                  : "/app"
              }
            >{t("Retrouver la team")}<ArrowUpRight size={17} />
            </Link>
          </Button>
          {groupId && <p className="error">{t("Ce groupe est introuvable ou inaccessible.")}</p>}
        </div>
      )}
      {user.role === "ADMIN" && creatingGroup && (
        <GroupEditor
          close={() => setCreatingGroup(false)}
          onSaved={(created) => {
            setSearch("");
            setInfo(false);
            router.push(`/app/groups/${created.id}`);
          }}
        />
      )}
      {photo && group && photo.groupId === group.id && messages.some(message => message.id === photo.id) && <MediaViewer key={photo.id} item={photo} close={() => setPhoto(null)} />}
    </div>
  );
  return studentHome ? <StudentHome /> : content;
}
