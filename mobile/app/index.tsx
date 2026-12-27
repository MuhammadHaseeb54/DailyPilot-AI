import React from "react";
import { Redirect } from "expo-router";

import { LoadingView } from "../src/components/StateViews";
import { useAuth } from "../src/context/AuthContext";

export default function IndexScreen() {
  const { isLoading, isAuthenticated } = useAuth();
  if (isLoading) {
    return <LoadingView message="Restoring your DayPilot AI session..." />;
  }
  return <Redirect href={isAuthenticated ? "/(tabs)/home" : "/login"} />;
}
