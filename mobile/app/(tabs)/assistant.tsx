import React, { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { Badge } from "../../src/components/Badge";
import { PilotMascot } from "../../src/components/PilotMascot";
import { ProposalCard } from "../../src/components/ProposalCard";
import { ErrorBanner } from "../../src/components/StateViews";
import { useTheme } from "../../src/context/ThemeContext";
import { daypilotApi } from "../../src/services/daypilotApi";
import type { ScheduleProposal } from "../../src/types/api";

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: string[];
  proposal?: ScheduleProposal | null;
}

export default function AssistantScreen() {
  const { colors, gradients, shadows } = useTheme();
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const starterCards = [
    {
      icon: "chatbubble-ellipses" as const,
      cardBg: colors.bentoPurpleBg,
      iconBg: colors.primary,
      title: "Add Tasks Naturally",
      subtitle: "Tell me what you need to finish and I'll structure it.",
      prompt:
        "Tomorrow I need to study machine learning for two hours, work on my FYP for one hour, and apply for three internships.",
    },
    {
      icon: "calendar" as const,
      cardBg: colors.bentoCoralBg,
      iconBg: colors.coral,
      title: "What Should I Do Today?",
      subtitle: "Generate a realistic, conflict-free smart schedule.",
      prompt: "Plan my schedule for today",
    },
    {
      icon: "analytics" as const,
      cardBg: colors.bentoMintBg,
      iconBg: colors.mint,
      title: "What Did You Notice?",
      subtitle: "A gentle insight from your recent productivity patterns.",
      prompt: "How productive was I this week?",
    },
  ];

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;
    setInput("");
    setError(null);
    setSending(true);

    setMessages((prev) => [...prev, { id: `user-${Date.now()}`, role: "user", content }]);

    try {
      const reply = await daypilotApi.sendAssistantMessage({
        message: content,
        conversation_id: conversationId,
      });
      setConversationId(reply.conversation_id);
      setMessages((prev) => [
        ...prev,
        {
          id: reply.message.id,
          role: "assistant",
          content: reply.reply,
          tools: reply.tool_executions.map((t) => t.tool_name),
          proposal: reply.proposal,
        },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to reach AI Assistant.");
    } finally {
      setSending(false);
    }
  };

  const handleApproveProposal = async (proposalId: string) => {
    setProposalBusy(true);
    try {
      const updated = await daypilotApi.approveProposal(proposalId);
      setMessages((prev) =>
        prev.map((m) => (m.proposal?.id === proposalId ? { ...m, proposal: updated } : m))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to approve proposal.");
    } finally {
      setProposalBusy(false);
    }
  };

  const handleRejectProposal = async (proposalId: string) => {
    setProposalBusy(true);
    try {
      const updated = await daypilotApi.rejectProposal(proposalId);
      setMessages((prev) =>
        prev.map((m) => (m.proposal?.id === proposalId ? { ...m, proposal: updated } : m))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to reject proposal.");
    } finally {
      setProposalBusy(false);
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={styles.shell}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={20}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {error ? <ErrorBanner message={error} /> : null}

          {isEmpty ? (
            <View style={styles.welcomeWrap}>
              <PilotMascot mood="assistant" size={116} />
              <Text style={[styles.welcomeHeading, { color: colors.text }]}>
                Hello, How can{"\n"}I help you?
              </Text>

              <View style={styles.starterList}>
                {starterCards.map((card) => (
                  <TouchableOpacity
                    key={card.title}
                    activeOpacity={0.85}
                    onPress={() => sendMessage(card.prompt)}
                    style={[
                      styles.starterCard,
                      { backgroundColor: card.cardBg, borderColor: colors.border },
                      shadows.card,
                    ]}
                  >
                    <View style={[styles.starterIcon, { backgroundColor: card.iconBg }]}>
                      <Ionicons name={card.icon} size={20} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.starterTitle, { color: colors.text }]}>
                        {card.title}
                      </Text>
                      <Text style={[styles.starterSub, { color: colors.textSecondary }]}>
                        {card.subtitle}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.chatList}>
              <View
                style={[
                  styles.chatHeaderRow,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  shadows.card,
                ]}
              >
                <PilotMascot mood="assistant" size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.chatHeaderTitle, { color: colors.text }]}>
                    DayPilot AI Companion
                  </Text>
                  <Text style={[styles.chatHeaderSub, { color: colors.textMuted }]}>
                    Controlled tools • User-approved schedules
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setMessages([]);
                    setConversationId(undefined);
                  }}
                  style={[styles.newChatPill, { backgroundColor: colors.primaryLight }]}
                >
                  <Text style={[styles.newChatText, { color: colors.primaryDark }]}>New</Text>
                </TouchableOpacity>
              </View>

              {messages.map((m) => (
                <View
                  key={m.id}
                  style={[
                    styles.bubbleWrapper,
                    m.role === "user" ? styles.userAlign : styles.assistantAlign,
                  ]}
                >
                  {m.role === "user" ? (
                    <LinearGradient
                      colors={gradients.primaryButton}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[styles.bubble, shadows.card]}
                    >
                      <Text style={styles.userText}>{m.content}</Text>
                    </LinearGradient>
                  ) : (
                    <View
                      style={[
                        styles.bubble,
                        { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
                        shadows.card,
                      ]}
                    >
                      <Text style={[styles.assistantText, { color: colors.text }]}>
                        {m.content}
                      </Text>
                      {m.tools && m.tools.length > 0 ? (
                        <View style={styles.toolsRow}>
                          {m.tools.map((t, i) => (
                            <Badge
                              key={`${t}-${i}`}
                              label={`tool: ${t}`}
                              bg={colors.primaryLight}
                              color={colors.primaryDark}
                            />
                          ))}
                        </View>
                      ) : null}
                    </View>
                  )}

                  {m.proposal ? (
                    <View style={{ width: "100%", marginTop: 10 }}>
                      <ProposalCard
                        proposal={m.proposal}
                        busy={proposalBusy}
                        onApprove={handleApproveProposal}
                        onReject={handleRejectProposal}
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </ScrollView>

        <View style={styles.composerOuter}>
          <LinearGradient
            colors={gradients.aiBanner}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.composerFrame, shadows.card]}
          >
            <View style={styles.composerTopStrip}>
              <Text style={styles.composerTag}>✨ DayPilot Smart Assistant</Text>
              <Text style={styles.composerHint}>Approval gated</Text>
            </View>
            <View style={[styles.composerWhiteBox, { backgroundColor: colors.surface }]}>
              <TextInput
                value={input}
                onChangeText={setInput}
                placeholder="Ask anything about your tasks or schedule..."
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text }]}
                onSubmitEditing={() => sendMessage()}
              />
              <TouchableOpacity
                onPress={() => sendMessage()}
                disabled={sending || !input.trim()}
                style={styles.sendBtnWrap}
              >
                <LinearGradient colors={gradients.mintCta} style={styles.sendBtn}>
                  {sending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="paper-plane" size={18} color="#FFFFFF" />
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, maxWidth: 640, width: "100%", alignSelf: "center" },
  scrollContent: { padding: 18, paddingTop: 48, paddingBottom: 20, flexGrow: 1 },
  welcomeWrap: { alignItems: "center", paddingTop: 10 },
  welcomeHeading: {
    fontSize: 28,
    fontWeight: "900",
    textAlign: "center",
    marginTop: 8,
    marginBottom: 22,
    lineHeight: 34,
  },
  starterList: { width: "100%", gap: 12 },
  starterCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    padding: 15,
    gap: 12,
    borderWidth: 1,
  },
  starterIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  starterTitle: { fontSize: 15, fontWeight: "800" },
  starterSub: { fontSize: 12, marginTop: 2 },
  chatList: { paddingBottom: 12 },
  chatHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 20,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
  },
  chatHeaderTitle: { fontSize: 15, fontWeight: "800" },
  chatHeaderSub: { fontSize: 11 },
  newChatPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  newChatText: { fontSize: 12, fontWeight: "800" },
  bubbleWrapper: { marginBottom: 12, maxWidth: "92%" },
  userAlign: { alignSelf: "flex-end" },
  assistantAlign: { alignSelf: "flex-start", width: "94%" },
  bubble: { borderRadius: 22, padding: 14 },
  userText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", lineHeight: 20 },
  assistantText: { fontSize: 14, lineHeight: 21 },
  toolsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  composerOuter: { paddingHorizontal: 16, paddingBottom: 92, paddingTop: 6 },
  composerFrame: { borderRadius: 26, padding: 4 },
  composerTopStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  composerTag: { fontSize: 11, fontWeight: "800", color: "#FFFFFF" },
  composerHint: { fontSize: 11, fontWeight: "700", color: "rgba(255,255,255,0.88)" },
  composerWhiteBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  input: { flex: 1, fontSize: 14, paddingVertical: 8 },
  sendBtnWrap: { borderRadius: 20, overflow: "hidden" },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
