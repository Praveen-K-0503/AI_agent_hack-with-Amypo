import axios from "axios";
import { getApiUrl } from "../config";

export interface FacultyRosterStudent {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  department: string | null;
  is_assigned: boolean;
  assignment_id: string | null;
  course_name: string | null;
  semester: number | null;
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
  extracted_skills: string[];
  missing_sections: string[];
  ai_analysis: { keyword_coverage_pct?: number; score_label?: string } | null;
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
  actions: { id: string; action_item: string; status: string; shared_with_student: boolean }[];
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
  async getResumes(): Promise<FacultyResumeItem[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/resumes"))).data;
  },
  async reviewResume(resumeId: string, payload: { status: string; comments: string; suggestions?: string }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/resumes/${resumeId}/review`), payload);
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
  async createMentorshipSession(payload: { student_id: string; scheduled_at: string; agenda: string; summary?: string; private_notes?: string }): Promise<void> {
    await axios.post(getApiUrl("/api/v1/faculty/mentorship/sessions"), payload);
  },
  async updateMentorshipSession(sessionId: string, payload: { status?: string; summary?: string; private_notes?: string }): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/faculty/mentorship/sessions/${sessionId}`), payload);
  },
  async getGoals(): Promise<FacultyGoalItem[]> {
    return (await axios.get(getApiUrl("/api/v1/faculty/goals"))).data;
  },
  async addGoalFeedback(goalId: string, payload: { comment: string; status_after?: string; verified: boolean }): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/faculty/goals/${goalId}/feedback`), payload);
  },
  async askAssistant(question: string, student_id?: string): Promise<{ answer: string; blocked: boolean; evidence: { record_id: string; detail: string }[] }> {
    return (await axios.post(getApiUrl("/api/v1/faculty/assistant"), { question, student_id: student_id || undefined })).data;
  },
};
