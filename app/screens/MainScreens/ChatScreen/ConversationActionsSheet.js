import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SheetCard, SheetHeader } from "../../../components/SheetShell";

const DESTRUCTIVE = "#FF3B30";

/**
 * Body of the chat-list action sheet (long-press a conversation, or "More"
 * after swiping it): a title and grouped cards of rows, Messenger-style
 * (label on the left, icon on the right, destructive rows in red).
 *
 * groups: Array<Array<{ key, label, icon, destructive?, onPress }>>
 */
const ConversationActionsSheet = ({ title, groups, tokens, theme, onClose }) => (
  <View>
    <SheetHeader title={title} onClose={onClose} tokens={tokens} />
    <View style={{ gap: 12 }}>
      {groups
        .filter((rows) => rows.length > 0)
        .map((rows, groupIndex) => (
          <SheetCard key={groupIndex} tokens={tokens}>
            {rows.map((row, index) => {
              const color = row.destructive ? DESTRUCTIVE : theme.text;
              return (
                <TouchableOpacity
                  key={row.key}
                  activeOpacity={0.7}
                  onPress={row.onPress}
                  accessibilityRole="button"
                  style={[
                    styles.row,
                    index < rows.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: tokens.divider,
                    },
                  ]}
                >
                  <View style={styles.textBlock}>
                    <Text style={[styles.label, { color }]} numberOfLines={1}>
                      {row.label}
                    </Text>
                    {row.hint ? (
                      <Text style={[styles.hint, { color: theme.subText }]} numberOfLines={1}>
                        {row.hint}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name={row.icon} size={22} color={color} />
                </TouchableOpacity>
              );
            })}
          </SheetCard>
        ))}
    </View>
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  textBlock: {
    flex: 1,
    marginRight: 12,
  },
  label: {
    fontSize: 16,
    fontWeight: "600",
  },
  hint: {
    fontSize: 12,
    marginTop: 2,
  },
});

export default ConversationActionsSheet;
