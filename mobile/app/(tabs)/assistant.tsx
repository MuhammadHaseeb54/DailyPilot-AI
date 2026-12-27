import React, { useState } from "react";
import {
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
import { Button } from "../../src/components/Button";
import { ProposalCard } from "../../src/components/ProposalCard";
import { ErrorBanner } from "../../src/components/StateViews";
import { daypilotApi } from "../../src/services/daypilotApi";
import { Colors } from "../../src/theme/colors";
import type { ScheduleProposal } from "../../src/types/api";

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: string[];
  proposal?: ScheduleProposal | null;
  providerUsed?: string;
}

const QUICK_PROMPTS = [
  "Tomorrow I need to study machine learning for two hours and work on my FYP for one hour",
  "Plan my schedule for today",
  "How productive was I this week?",
  "Show my tasks",
];

export default function AssistantScreen() {
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm DayPilot AI. Tell me what you need to get done, ask me to build your daily plan, report a missed task for rescheduling, or review your productivity.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;
    setInput("");
    setError(null);
    setSending(true);

    const userBubble: ChatEntry = {
      id: `user-${Date.now()}`,
      role: "user",
      content,
    };
    setMessages((prev) => [...prev, userBubble]);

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
          providerUsed: reply.provider_used,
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

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 20 }}>
        {error ? <ErrorBanner message={error} /> : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          <View style={styles.promptRow}>
            {QUICK_PROMPTS.map((q) => (
              <TouchableOpacity
                key={q}
                onPress={() => sendMessage(q)}
                style={styles.promptChip}
              >
                <Text style={styles.promptChipText}>{q}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {messages.map((m) => (
          <View
            key={m.id}
            style={[
              styles.bubbleWrapper,
              m.role === "user" ? styles.userAlign : styles.assistantAlign,
            ]}
          >
            <View
              style={[
                styles.bubble,
                m.role === "user" ? styles.userBubble : styles.assistantBubble,
              ]}
            >
              <Text style={m.role === "user" ? styles.userText : styles.assistantText}>
                {m.content}
              </Text>
              {m.tools && m.tools.length > 0 ? (
                <View style={styles.toolsRow}>
                  {m.tools.map((t, i) => (
                    <Badge
                      key={`${t}-${i}`}
                      label={`tool: ${t}`}
                      bg={Colors.primaryLight}
                      color={Colors.primaryDark}
                    />
                  ))}
                </View>
              ) : null}
            </View>
            {m.proposal ? (
              <View style={{ width: "100%", marginTop: 8 }}>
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
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask DayPilot AI to plan, add tasks, or reschedule..."
          style={styles.input}
          onSubmitEditing={() => sendMessage()}
        />
        <Button title="Send" onPress={() => sendMessage()} loading={sending} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  promptRow: { flexDirection: "row", gap: 8 },
  promptChip: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 260,
  },
  promptChipText: { fontSize: 12, color: Colors.primaryDark, fontWeight: "600" },
  bubbleWrapper: { marginBottom: 12, maxWidth: "92%" },
  userAlign: { alignSelf: "flex-end" },
  assistantAlign: { alignSelf: "flex-start", width: "92%" },
  bubble: { borderRadius: 16, padding: 12 },
  userBubble: { backgroundColor: Colors.primary },
  assistantBubble: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  userText: { color: "#FFFFFF", fontSize: 14 },
  assistantText: { color: Colors.text, fontSize: 14, lineHeight: 20 },
  toolsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  inputBar: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
    color: Colors.text,
  },
});
