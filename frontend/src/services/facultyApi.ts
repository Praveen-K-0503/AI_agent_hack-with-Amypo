import axios from "axios";
import { getApiUrl } from "../config";

export interface FacultyRosterStudent {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  department: string | null;
  roll_number?: string | null;
  year?: number | null;
  semester: number | null;
  leetcode_username?: string | null;
  leetcode_connected?: boolean;
  leetcode_last_synced_at?: string | null;
  leetcode_total_solved?: number | null;
  is_assigned: boolean;
  assignment_id: string | null;
  course_name: string | null;
}

export interface FacultyDashboardData {
  faculty: {
    id: string;
    username: string;
    full_name: string;
    department: string | null;
    email: string | null;
  };
  summary: {
    assigned_students: number;
    assigned_courses: number;
    avg_cgpa: number | null;
    avg_attendance_pct: number | null;
    students_needing_attention: number;
    active_warnings: number;
    warning_breakdown: { low: number; medium: number; high: number };
    pending_resume_reviews: number;
    pending_interview_evaluations: number;
    goals_total: number;
    goals_completed: number;
    goals_awaiting_review: number;
    upcoming_meetings: number;
  };
  courses: string[];
  students: {
    id: string;
    name: string;
    username: string;
    department: string | null;
    cgpa: number | null;
    attendance_pct: number | null;
  }[];
  upcoming_sessions: {
    id: string;
    student_id: string;
    student_name: string;
    scheduled_at: string | null;
    agenda: string;
    status: string;
  }[];
}

export interface FacultyNotification {
  id: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  created_at: string | null;
}

export interface Student360Data {
  basic: {
    id: string;
    username: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    department: string | null;
    roll_number: string | null;
    year: number | null;
    semester: number | null;
    academic_period: string | null;
    career_goal: string | null;
    bio: string | null;
  };
  academics: {
    cgpa: number | null;
    attendance_pct: number | null;
    records: {
      id: string;
      semester: number;
      subject_code: string;
      subject_name: string;
      credits: number;
      internal_marks: number | null;
      external_marks: number | null;
      grade_point: number | null;
      entry_source: string;
    }[];
    attendance: {
      id: string;
      semester: number;
      subject_name: string;
      classes_held: number;
      classes_attended: number;
      attendance_pct: number;
    }[];
  };
  skills: { id: string; skill_name: string; proficiency: string; source: string }[];
  resumes: { id: string; original_filename: string; extracted_skills: string[]; missing_sections: string[]; uploaded_at: string | null }[];
  interviews: { id: string; category: string; question_text: string; rubric_score: number; created_at: string | null }[];
  learning: {
    career_goal: string | null;
    completed_count: number;
    total_count: number;
    progress_pct: number | null;
    items: { id: string; domain: string; topic: string; target_week: number; status: string }[];
    guidance: { id: string; recommendation: string; resource_title: string | null; created_at: string | null }[];
  };
  warnings: { id: string; category: string; severity: string; reason: string; status: string }[];
  goals: { id: string; title: string; category: string; status: string; progress_pct: number }[];
  mentorship: { id: string; scheduled_at: string | null; agenda: string; status: string; summary: string | null }[];
}

export interface FacultyAcademicAnalytics {
  subject_averages: {
    subject_code: string;
    subject_name: string;
    avg_internal: number | null;
    avg_gp: number | null;
    count: number;
  }[];
  attendance_distribution: { bucket: string; count: number }[];
  students: { student_id: string; name: string; cgpa: number | null; attendance_pct: number | null }[];
}

export interface FacultyPlacementOverview {
  students: {
    student_id: string;
    name: string;
    department: string | null;
    cgpa: number | null;
    attendance_pct: number | null;
    skills: string[];
    career_goal: string | null;
    resume_uploaded: boolean;
    interview_attempts: number;
    avg_interview_score: number | null;
  }[];
  companies: {
    id: string;
    name: string;
    target_role: string;
    min_gpa: number;
    min_attendance: number;
    required_skills: string[];
    package_lpa: number;
  }[];
}

export interface FacultyResumeItem {
  id: string;
  student_id: string;
  student_name: string;
  original_filename: string;
  size_bytes?: number;
  extracted_skills: string[];
  missing_sections: string[];
  ai_analysis: { score?: number; grade?: string; target?: string; keyword_coverage_pct?: number; score_label?: string } | null;
  ats_score?: number | null;
  ats_grade?: string | null;
  is_placement_ready?: boolean;
  placement_target?: string | null;
  shared_with_faculty_at?: string | null;
  uploaded_at: string | null;
  review_status: string;
  reviews: { id: string; status: string; comments: string; suggestions: string | null; reviewed_at: string | null }[];
}

export interface FacultyInterviewItem {
  id: string;
  student_id: string;
  student_name: string;
  category: string;
  question_text: string;
  answer_text: string;
  rubric_score: number;
  created_at: string | null;
  evaluations: {
    id: string;
    technical_score: number;
    problem_solving_score: number;
    communication_score: number;
    logical_thinking_score: number;
    confidence_score: number;
    feedback: string;
    recommended_topics: string | null;
    evaluated_at: string | null;
  }[];
}

export interface FacultyLearningRow {
  student_id: string;
  student_name: string;
  roadmap_id: string | null;
  career_goal: string | null;
  completed_count: number;
  total_count: number;
  progress_pct: number | null;
  items?: {
    id: string;
    domain: string;
    topic: string;
    target_week: number;
    is_skill_gap: boolean;
    status: string;
  }[];
  guidance: { id: string; recommendation: string; resource_title: string | null; resource_url: string | null; created_at: string | null }[];
}

export interface FacultyWarningItem {
  id: string;
  student_id: string;
  student_name: string;
  category: string;
  severity: "low" | "medium" | "high";
  reason: string;
  evidence: Record<string, unknown>;
  recommended_action: string;
  status: string;
  detected_at: string | null;
  reviews: { id: string; action: string; comment: string; created_at: string | null }[];
}

export interface FacultyMentorshipSession {
  id: string;
  student_id: string;
  student_name: string;
  scheduled_at: string | null;
  agenda: string;
  summary: string | null;
  private_notes: string | null;
  next_follow_up_at: string | null;
  status: string;
  actions: { id: string; action_item: string; due_date?: string | null; status: string; shared_with_student: boolean }[];
}

export interface FacultyGoalItem {
  id: string;
  student_id: string;
  student_name: string;
  title: string;
  description: string | null;
  category: string;
  target_date: string | null;
  progress_pct: number;
  status: string;
  evidence_text: string | null;
  milestones: { id: string; title: string; is_completed: boolean }[];
  feedback: { id: string; comment: string; status_after: string | null; verified: boolean; created_at: string | null }[];
}

export const facultyApi = {
  async getDashboard(): Promise<FacultyDashboardData> {
    return (await axios.get(getApiUrl("/api/v1/faculty/dashboard"))).data;
  },
  async getNotifications(): Promise<FacultyNotification[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/notifications"))).data;
  },
  async sendAnnouncement(payload: { title: string; message: string; category?: string; send_email?: boolean }): Promise<{ status: string; notified_students: number; emailed_recipients: number }> {
    return (await axios.post(getApiUrl("/api/v1/faculty/announcements"), payload)).data;
  },
  async getRoster(): Promise<FacultyRosterStudent[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/roster"))).data;
  },
  async assignStudent(student_id: string, course_name?: string, semester?: number): Promise<void> {
    await axios.post(getApiUrl("/api/v1/faculty/assignments"), { student_id, course_name, semester });
  },
  async unassignStudent(assignmentId: string): Promise<void> {
    await axios.delete(getApiUrl(`/api/v1/faculty/assignments/${assignmentId}`));
  },
  async getStudent360(studentId: string): Promise<Student360Data> {
    return (await axios.get(getApiUrl(`/api/v1/faculty/students/${studentId}/360`))).data;
  },
  async getAcademicAnalytics(semester?: number): Promise<FacultyAcademicAnalytics> {
    const qs = semester ? `?semester=${semester}` : "";
    return (await axios.get(getApiUrl(`/api/v1/faculty/analytics/academics${qs}`))).data;
  },
  async getPlacementOverview(): Promise<FacultyPlacementOverview> {
    return (await axios.get(getApiUrl("/api/v1/faculty/placement/overview"))).data;
  },
  async exportCohortCsv(): Promise<Blob> {
    return (await axios.get(getApiUrl("/api/v1/faculty/export/cohort.csv"), { responseType: "blob" })).data;
  },
  async getResumes(): Promise<FacultyResumeItem[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/resumes"))).data;
  },
  async reviewResume(resumeId: string, payload: { status: string; comments: string; suggestions?: string }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/resumes/${resumeId}/review`), payload);
  },
  async downloadResumePdf(resumeId: string, filename: string): Promise<void> {
    const resp = await axios.get(getApiUrl(`/api/v1/faculty/resumes/${resumeId}/download`), { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([resp.data], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "resume.pdf";
    a.click();
    URL.revokeObjectURL(url);
  },
  async getInterviews(): Promise<FacultyInterviewItem[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/interviews"))).data;
  },
  async evaluateInterview(attemptId: string, payload: {
    technical_score: number;
    problem_solving_score: number;
    communication_score: number;
    logical_thinking_score: number;
    confidence_score: number;
    feedback: string;
    recommended_topics?: string;
  }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/interviews/${attemptId}/evaluate`), payload);
  },
  async getLearning(): Promise<FacultyLearningRow[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/learning"))).data;
  },
  async addGuidance(payload: { student_id: string; roadmap_id?: string | null; recommendation: string; resource_title?: string; resource_url?: string }): Promise<void> {
    await axios.post(getApiUrl("/api/v1/faculty/learning/guidance"), payload);
  },
  async getWarnings(): Promise<FacultyWarningItem[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/warnings"))).data;
  },
  async evaluateWarnings(): Promise<{ created: number; students_checked: number }> {
    return (await axios.post(getApiUrl("/api/v1/faculty/warnings/evaluate"))).data;
  },
  async reviewWarning(warningId: string, payload: { action: string; comment: string }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/warnings/${warningId}/review`), payload);
  },
  async createIntervention(payload: { student_id: string; warning_id?: string; title: string; description: string }): Promise<void> {
    await axios.post(getApiUrl("/api/v1/faculty/interventions"), payload);
  },
  async getMentorshipSessions(): Promise<FacultyMentorshipSession[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/mentorship/sessions"))).data;
  },
  async createMentorshipSession(payload: { student_id: string; scheduled_at: string; agenda: string; summary?: string; private_notes?: string; next_follow_up_at?: string }): Promise<void> {
    await axios.post(getApiUrl("/api/v1/faculty/mentorship/sessions"), payload);
  },
  async updateMentorshipSession(sessionId: string, payload: { status?: string; summary?: string; private_notes?: string; next_follow_up_at?: string }): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/faculty/mentorship/sessions/${sessionId}`), payload);
  },
  async addMentorshipAction(sessionId: string, payload: { action_item: string; due_date?: string; shared_with_student: boolean }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/mentorship/sessions/${sessionId}/actions`), payload);
  },
  async updateMentorshipAction(actionId: string, status: "pending" | "in_progress" | "completed"): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/faculty/mentorship/actions/${actionId}`), { status });
  },
  async getGoals(): Promise<FacultyGoalItem[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/goals"))).data;
  },
  async assignGoal(payload: { student_id: string; title: string; description?: string; category: string; target_date?: string; milestones?: string[] }): Promise<void> {
    await axios.post(getApiUrl("/api/v1/faculty/goals"), payload);
  },
  async addGoalFeedback(goalId: string, payload: { comment: string; status_after?: string; verified: boolean }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/goals/${goalId}/feedback`), payload);
  },
  async askAssistant(question: string, student_id?: string): Promise<{ answer: string; blocked: boolean; evidence: { record_id: string; detail: string }[] }> {
    return (await axios.post(getApiUrl("/api/v1/faculty/assistant"), { question, student_id: student_id || undefined })).data;
  },
  async getStudentLeetCode(studentId: string, role = "sde"): Promise<StudentLeetCodeIntelligence> {
    return (await axios.get(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode?role=${encodeURIComponent(role)}`))).data;
  },
  async syncStudentLeetCode(studentId: string): Promise<{ synced: boolean; total_solved: number; synced_at: string }> {
    return (await axios.post(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/sync`))).data;
  },
  async recordManualLeetCodeSnapshot(
    studentId: string,
    payload: {
      leetcode_username?: string;
      total_solved: number;
      easy_solved: number;
      medium_solved: number;
      hard_solved: number;
      contest_rating?: number;
      current_streak?: number;
      longest_streak?: number;
      topic_counts?: Record<string, number>;
      notes?: string;
    }
  ): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/manual-snapshot`), payload);
  },
  async getStudentLeetCodeTimeline(
    studentId: string,
    range = "30d",
    start?: string,
    end?: string
  ): Promise<LeetCodeTimelineResponse> {
    const params = new URLSearchParams({ range });
    if (start) params.set("start", start);
    if (end) params.set("end", end);
    return (await axios.get(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/timeline?${params.toString()}`))).data;
  },
  async getStudentLeetCodeReadiness(studentId: string, role: string): Promise<LeetCodeReadiness> {
    return (await axios.get(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/readiness?role=${encodeURIComponent(role)}`))).data;
  },
  async createLeetCodeTopicTarget(
    studentId: string,
    payload: {
      topic_name: string;
      target_count: number;
      difficulty_focus: string;
      comment?: string;
      due_date?: string;
      assign_as_goal?: boolean;
    }
  ): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/targets`), payload);
  },
  async updateLeetCodeTopicTarget(
    studentId: string,
    targetId: string,
    payload: { target_count?: number; comment?: string; status?: string; due_date?: string }
  ): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/targets/${targetId}`), payload);
  },
  async actOnLeetCodeRecommendation(
    studentId: string,
    recId: string,
    payload: {
      action: "accept" | "reject" | "complete" | "edit";
      suggested_target?: number;
      faculty_note?: string;
      assign_as_goal?: boolean;
      due_date?: string;
    }
  ): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/students/${studentId}/leetcode/recommendations/${recId}/action`), payload);
  },
};

export interface LeetCodeSkillGap {
  topic_name: string;
  problems_solved: number;
  target_count: number | null;
  remaining_target: number | null;
  progress_pct: number | null;
  gap_level: "on_track" | "strong" | "moderate" | "limited_practice";
  gap_label: string;
  target_id: string | null;
  target_status: string | null;
  difficulty_focus: string | null;
  comment: string | null;
  due_date: string | null;
  linked_goal_id: string | null;
}

export interface LeetCodeReadiness {
  role_key: string;
  role_label: string;
  available_roles: { key: string; label: string }[];
  assessment_label: string;
  preparation_status: string;
  overall_pct: number;
  benchmarks: {
    total: { current: number; target: number };
    medium: { current: number; target: number };
    hard: { current: number; target: number };
    streak: { current: number; target: number };
  };
  topic_checks: { topic: string; current: number; target: number; progress_pct: number; status: string }[];
  strong_areas: string[];
  improvement_areas: string[];
  missing_areas: string[];
  next_steps: string[];
}

export interface LeetCodeTimelineResponse {
  range: string;
  start: string;
  end: string;
  snapshot_count: number;
  snapshots: {
    id: string;
    date: string;
    synced_at: string | null;
    total: number;
    easy: number;
    medium: number;
    hard: number;
    streak: number;
    contest_rating: number | null;
    source_type: string;
  }[];
  daily_submissions: { date: string; submissions: number }[];
  comparison: {
    baseline_date: string | null;
    current_date: string | null;
    total_delta: number;
    easy_delta: number;
    medium_delta: number;
    hard_delta: number;
  } | null;
  note: string | null;
}

export interface StudentLeetCodeIntelligence {
  student: {
    id: string;
    username: string;
    full_name: string;
    department: string | null;
    roll_number: string | null;
    year: number | null;
    semester: number | null;
    career_goal: string | null;
  };
  profile: {
    connected: boolean;
    leetcode_username: string | null;
    profile_url: string | null;
    source_type: "live_sync" | "manual_submission" | "cached" | "unavailable";
    last_synced_at: string | null;
    snapshot_count: number;
  };
  overview: {
    total_solved: number;
    easy_solved: number;
    medium_solved: number;
    hard_solved: number;
    acceptance_rate: number | null;
    ranking: number | null;
    contest_rating: number | null;
    contest_global_ranking: number | null;
    attended_contests: number;
    top_percentage: number | null;
    current_streak: number;
    longest_streak: number;
    active_days: number;
    limited_topics_count: number;
    badges: string[];
    recent_submissions: { title: string; url: string | null; submitted_at: string | null }[];
  };
  skill_gaps: LeetCodeSkillGap[];
  consistency: {
    has_calendar_data: boolean;
    current_streak: number | null;
    longest_streak: number | null;
    active_days: number | null;
    daily_activity: { date: string; count: number }[];
    weekly_activity: { week: string; submissions: number }[];
    monthly_activity: { month: string; submissions: number }[];
    quiet_gaps: { from: string; to: string; days: number }[];
    insights: string[];
  };
  difficulty_progression: {
    easy_solved: number;
    medium_solved: number;
    hard_solved: number;
    total_solved: number;
    easy_pct: number;
    medium_pct: number;
    hard_pct: number;
    deltas: { total: number; easy: number; medium: number; hard: number; since: string | null } | null;
    timeline: { date: string; synced_at: string | null; total: number; easy: number; medium: number; hard: number; source_type: string }[];
    notes: string[];
  };
  contest_history: { title: string; date: string | null; rating: number; ranking: number | null }[];
  placement_readiness: LeetCodeReadiness;
  recommendations: {
    id: string;
    topic_name: string;
    reason: string;
    current_count: number;
    suggested_target: number;
    suggested_difficulty: string;
    priority: "high" | "medium" | "low";
    status: "pending" | "accepted" | "rejected" | "completed";
    faculty_note: string | null;
    linked_goal_id: string | null;
    updated_at: string | null;
  }[];
  targets: {
    id: string;
    topic_name: string;
    target_count: number;
    current_count: number;
    difficulty_focus: string;
    comment: string | null;
    status: string;
    due_date: string | null;
    linked_goal_id: string | null;
  }[];
}
