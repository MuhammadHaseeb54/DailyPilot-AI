import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export interface NotificationPermissionStatus {
  granted: boolean;
  canAskAgain: boolean;
  expoPushToken: string | null;
  guidance?: string;
}

export async function requestNotificationPermissions(): Promise<NotificationPermissionStatus> {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("daypilot-reminders", {
        name: "DayPilot Reminders",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    let canAskAgain = existing.canAskAgain;

    if (finalStatus !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
      canAskAgain = requested.canAskAgain;
    }

    if (finalStatus !== "granted") {
      return {
        granted: false,
        canAskAgain,
        expoPushToken: null,
        guidance:
          "Notifications are disabled. Open device Settings > Notifications > DayPilot AI to enable reminders and task check-ins.",
      };
    }

    let pushToken: string | null = null;
    if (Device.isDevice) {
      try {
        const tokenObj = await Notifications.getExpoPushTokenAsync();
        pushToken = tokenObj.data;
      } catch {
        pushToken = null;
      }
    }

    return { granted: true, canAskAgain: true, expoPushToken: pushToken };
  } catch {
    return {
      granted: false,
      canAskAgain: false,
      expoPushToken: null,
      guidance: "Notifications require a physical Android/iOS device or Expo Go build.",
    };
  }
}

export async function scheduleLocalTaskReminder(params: {
  title: string;
  body: string;
  triggerDate: Date;
  occurrenceId: string;
}): Promise<string | null> {
  if (params.triggerDate.getTime() <= Date.now()) return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        data: { occurrenceId: params.occurrenceId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: params.triggerDate,
      },
    });
  } catch {
    return null;
  }
}
