function mapProgress(progress = {}) {
  return {
    completedActivities: progress.completed_activities || 0,
    totalActivities: progress.total_activities || 0,
    percentComplete: progress.percent_complete || 0,
    isComplete: Boolean(progress.is_complete),
    lastAccessedAt: progress.last_accessed_at || null,
  };
}

export function mapGoalLibraryFromApi(payload) {
  return (payload.goals || []).map((goal) => ({
    goalId: goal.goal_id,
    title: goal.title,
    description: goal.description,
    skillArea: goal.skill_area,
    status: goal.status,
    createdAt: goal.created_at,
    updatedAt: goal.updated_at,
    journey: goal.journey ? {
      planId: goal.journey.plan_id,
      versionId: goal.journey.version_id,
      title: goal.journey.title,
      summary: goal.journey.summary,
      progress: mapProgress(goal.journey.progress),
    } : null,
  }));
}

export async function loadGoalLibrary() {
  const response = await fetch("/api/goals", { cache: "no-store" });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "We couldn’t gather your journeys.");
    error.code = payload?.error?.code || "goal_library_failed";
    error.status = response.status;
    throw error;
  }
  return mapGoalLibraryFromApi(payload);
}
