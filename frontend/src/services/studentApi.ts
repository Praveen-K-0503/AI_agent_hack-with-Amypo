import axios from "axios";
import { getApiUrl } from "../config";

export interface StudentDashboardData {
  student: {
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
    created_at: string | null;
  };
  skills: StudentSkillItem[];
  latest_resume: {
    id: string;
    original_filename: string;
    extracted_skills_count: number;
    missing_sections: string[];
    uploaded_at: string | null;
  } | null;
  overview: {
    current_cgpa: number | null;
    attendance_pct: number | null;
    total_credits: number;
    total_classes_held: number;
    total_classes_attended: number;
    placement_readiness: number | null;
    skills_count: number;
    roadmap_goal: string | null;
    roadmap_progress_pct: number | null;
    roadmap_completed: number;
    roadmap_total: number;
    resume_uploaded: boolean;
    resume_count: number;
    interview_attempts: number;
    avg_interview_score: number | null;
    unread_notifications: number;
  };
  academics: {
    semester_trend: { semester: number; gpa: number }[];
    subjects: AcademicRecordItem[];
    attendance: AttendanceRecordItem[];
  };
  recent_attempts: {
    id: string;
    category: string;
    question_text: string;
    rubric_score: number;
    max_score: number;
    created_at: string | null;
  }[];
  upcoming_activities: StudentNotificationItem[];
  recommendations: {
    type: string;
    title: string;
    reason: string;
    action_tab: string;
  }[];
}

export interface StudentSkillItem {
  id: string;
  skill_name: string;
  proficiency: "beginner" | "intermediate" | "advanced";
  source: "self" | "resume" | "verified";
}

export interface StudentProfileData {
  id: string;
  username: string;
  full_name: string | null;
  email: string | null;
  department: string | null;
  phone: string | null;
  roll_number: string | null;
  year: number | null;
  semester: number | null;
  academic_period: string | null;
  current_cgpa: number | null;
  career_goal: string | null;
  leetcode_username: string | null;
  bio: string | null;
  skills: StudentSkillItem[];
}

export interface LeetCodeStats {
  linked?: boolean;
  found: boolean;
  username: string | null;
  real_name?: string | null;
  profile_url?: string;
  ranking?: number | null;
  reputation?: number;
  total_solved?: number;
  easy_solved?: number;
  medium_solved?: number;
  hard_solved?: number;
  acceptance_rate?: number;
  contest_rating?: number | null;
  contest_global_ranking?: number | null;
  attended_contests?: number;
  top_percentage?: number | null;
  badges?: string[];
  recent_submissions?: { title: string; url: string | null; submitted_at: string | null }[];
  fetched_at?: string;
  error?: string;
  message?: string;
}

export interface AcademicRecordItem {
  id: string;
  semester: number;
  subject_code: string;
  subject_name: string;
  credits: number;
  internal_marks: number | null;
  external_marks: number | null;
  grade_point: number | null;
  entry_source: string;
}

export interface AttendanceRecordItem {
  id: string;
  semester: number;
  subject_name: string;
  classes_held: number;
  classes_attended: number;
  attendance_pct: number;
  entry_source: string;
}

export interface AcademicsResponse {
  summary: {
    current_cgpa: number | null;
    attendance_pct: number | null;
    semester_trend: { semester: number; gpa: number }[];
    total_credits: number;
    total_classes_held: number;
    total_classes_attended: number;
  };
  records: AcademicRecordItem[];
  attendance: AttendanceRecordItem[];
}

export interface AtsDimensionScore {
  name: string;
  score: number;
  max: number;
}

export interface AtsRecommendation {
  priority: "high" | "medium" | "low";
  category: string;
  message: string;
}

export interface ResumeAnalysis {
  target: string;
  score_label: string;
  ats_score?: number;
  grade?: string;
  keyword_coverage_pct: number;
  matched_keywords: string[];
  missing_keywords: string[];
  missing_sections: string[];
  present_sections?: string[];
  dimension_scores?: AtsDimensionScore[];
  contact_detected?: {
    email: boolean;
    phone: boolean;
    linkedin: boolean;
    github: boolean;
    leetcode: boolean;
  };
  word_count?: number;
  bullet_count?: number;
  metrics_count?: number;
  action_verbs_found?: string[];
  categories_covered?: number;
  recommendations?: AtsRecommendation[];
  suggestions: string[];
  analyzed_at: string;
}

export interface VoiceAgentQuestion {
  id: string;
  category: string;
  difficulty: string;
  question: string;
  criteria: string[];
  spoken_prompt: string;
}

export interface VoiceSessionStartResponse {
  agent: { id: string; name: string; role: string; responsibility: string };
  candidate_name: string;
  welcome_speech: string;
  questions: VoiceAgentQuestion[];
}

export interface VoiceTurnResponse {
  attempt_id: string;
  category: string;
  question_id: string;
  question_text: string;
  rubric_score: number;
  max_score: number;
  feedback: InterviewFeedback;
  spoken_feedback: string;
}

export interface CodingChallenge {
  id: string;
  title: string;
  difficulty: string;
  skills: string[];
  function_name: string;
  prompt: string;
  examples: { input: string; output: string }[];
  constraints: string[];
  starter_code_python: string;
  starter_code_js: string;
  total_tests: number;
}

export interface CodingSubmitResponse {
  attempt_id: string;
  challenge_id: string;
  title: string;
  language: string;
  passed: number;
  total: number;
  score: number;
  runtime_error: string | null;
  test_results: { passed: boolean; expected: unknown; got?: unknown; error?: string; note?: string }[];
  summary: string;
}

export interface FinalEvaluationReport {
  overall_score: number;
  grade: string;
  verdict: string;
  voice: {
    questions_answered: number;
    avg_score: number;
    concept_avg: number;
    depth_avg: number;
    structure_avg: number;
  };
  mcq: {
    total: number;
    correct: number;
    accuracy_pct: number;
    skill_breakdown: { skill: string; correct: number; attempted: number; accuracy_pct: number }[];
  };
  coding?: CodingSubmitResponse | null;
  strengths: string[];
  weak_areas: string[];
  action_plan: string[];
  spoken_summary: string;
}

export interface McqStats {
  total_seen: number;
  total_answered: number;
  total_correct: number;
  accuracy_pct: number;
  student_skills: string[];
  skill_breakdown: {
    skill: string;
    attempted: number;
    correct: number;
    accuracy_pct: number;
  }[];
}

export interface McqQuestionItem {
  attempt_id: string;
  skill: string;
  difficulty: string;
  question: string;
  options: string[];
  source: string;
}

export interface McqGenerateResponse {
  count: number;
  focus_skill: string;
  based_on_skills: string[];
  previously_seen_excluded: number;
  questions: McqQuestionItem[];
}

export interface McqSubmitResponse {
  total: number;
  correct: number;
  accuracy_pct: number;
  results: {
    attempt_id: string;
    skill: string;
    question: string;
    options: string[];
    selected_index: number;
    correct_index: number;
    is_correct: boolean;
    explanation: string;
  }[];
}

export interface StudentResumeItem {
  id: string;
  original_filename: string;
  size_bytes: number;
  sha256: string;
  text_extracted: boolean;
  extracted_skills: string[];
  extracted_education: string[];
  missing_sections: string[];
  last_analysis: ResumeAnalysis | null;
  is_placement_ready?: boolean;
  placement_target?: string | null;
  shared_with_faculty_at?: string | null;
  faculty_reviews?: {
    id: string;
    faculty_name: string;
    status: string;
    comments: string;
    suggestions: string | null;
    reviewed_at: string | null;
  }[];
  uploaded_at: string | null;
}

export interface RoadmapItem {
  id: string;
  domain: string;
  topic: string;
  target_week: number;
  is_skill_gap: boolean;
  status: "pending" | "in_progress" | "completed";
}

export interface RoadmapGuidanceNote {
  id: string;
  faculty_name: string;
  recommendation: string;
  resource_title: string | null;
  resource_url: string | null;
  created_at: string | null;
}

export interface RoadmapAdaptation {
  signal: string;
  reason: string;
  added: string;
}

export interface RoadmapResponse {
  roadmap: { id: string; career_goal: string; updated_at: string | null } | null;
  available_goals: string[];
  progress_pct: number;
  completed_count?: number;
  total_count?: number;
  skill_gap_summary?: {
    total_required: number;
    covered: string[];
    missing: string[];
    coverage_pct: number;
  };
  adaptations?: RoadmapAdaptation[];
  gaps_refreshed?: number;
  items: RoadmapItem[];
  guidance_notes?: RoadmapGuidanceNote[];
}

export interface InterviewQuestion {
  id: string;
  category: string;
  difficulty: string;
  question: string;
  criteria: string[];
}

export interface InterviewFeedback {
  rubric_score: number;
  breakdown: {
    concept_coverage: number;
    depth_and_clarity: number;
    structure_and_examples: number;
  };
  matched_concepts: string[];
  missing_concepts: string[];
  criteria: string[];
  strengths: string[];
  improvements: string[];
  word_count: number;
  evaluation_note: string;
}

export interface InterviewAttempt {
  id: string;
  category: string;
  question_id: string;
  question_text: string;
  answer_text?: string;
  rubric_score: number;
  max_score: number;
  feedback: InterviewFeedback;
  created_at: string | null;
}

export interface StudentNotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  due_date: string | null;
  is_read: boolean;
  created_at: string | null;
}

export interface PlacementCompanyOption {
  id: string;
  name: string;
  target_role: string;
  package_lpa: number;
}

export const studentApi = {
  async getDashboard(): Promise<StudentDashboardData> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/dashboard"));
    return data;
  },
  async getProfile(): Promise<StudentProfileData> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/profile"));
    return data;
  },
  async updateProfile(payload: Partial<Omit<StudentProfileData, "id" | "username" | "email" | "skills">>): Promise<StudentProfileData> {
    const { data } = await axios.put(getApiUrl("/api/v1/student/profile"), payload);
    return data;
  },
  async getMyLeetCode(refresh = false): Promise<LeetCodeStats> {
    const { data } = await axios.get(getApiUrl(`/api/v1/student/leetcode?refresh=${refresh}`));
    return data;
  },
  async lookupLeetCode(username: string, refresh = false): Promise<LeetCodeStats> {
    const { data } = await axios.get(
      getApiUrl(`/api/v1/student/leetcode/${encodeURIComponent(username)}?refresh=${refresh}`)
    );
    return data;
  },
  async upsertSkill(skill_name: string, proficiency: "beginner" | "intermediate" | "advanced"): Promise<StudentSkillItem> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/skills"), { skill_name, proficiency });
    return data;
  },
  async deleteSkill(id: string): Promise<void> {
    await axios.delete(getApiUrl(`/api/v1/student/skills/${id}`));
  },
  async getNotifications(limit = 20, offset = 0): Promise<{ total: number; unread_count: number; items: StudentNotificationItem[] }> {
    const { data } = await axios.get(getApiUrl(`/api/v1/student/notifications?limit=${limit}&offset=${offset}`));
    return data;
  },
  async markNotificationRead(id: string): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/student/notifications/${id}/read`));
  },
  async markAllNotificationsRead(): Promise<{ marked_read: number; unread_count: number }> {
    const { data } = await axios.patch(getApiUrl("/api/v1/student/notifications/read-all"));
    return data;
  },
  async getAcademics(): Promise<AcademicsResponse> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/academics"));
    return data;
  },
  async upsertAcademicRecord(payload: Omit<AcademicRecordItem, "id" | "entry_source">): Promise<AcademicRecordItem> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/academics"), payload);
    return data;
  },
  async deleteAcademicRecord(id: string): Promise<void> {
    await axios.delete(getApiUrl(`/api/v1/student/academics/${id}`));
  },
  async facultyListStudents(): Promise<{ id: string; username: string; full_name: string; email: string | null; department: string | null }[]> {
    const { data } = await axios.get(getApiUrl("/api/v1/faculty/students"));
    return Array.isArray(data) ? data : [];
  },
  async facultyListAttendance(studentOperatorId?: string): Promise<(AttendanceRecordItem & { student_operator_id: string; student_name: string; updated_at: string | null })[]> {
    const qs = studentOperatorId ? `?student_operator_id=${encodeURIComponent(studentOperatorId)}` : "";
    const { data } = await axios.get(getApiUrl(`/api/v1/faculty/attendance${qs}`));
    return Array.isArray(data) ? data : [];
  },
  async facultyUpsertAttendance(payload: { student_operator_id: string; semester: number; subject_name: string; classes_held: number; classes_attended: number }): Promise<AttendanceRecordItem & { student_operator_id: string; student_name: string }> {
    const { data } = await axios.post(getApiUrl("/api/v1/faculty/attendance"), payload);
    return data;
  },
  async getCompanies(): Promise<PlacementCompanyOption[]> {
    const { data } = await axios.get(getApiUrl("/api/v1/placement/companies"));
    return Array.isArray(data) ? data : [];
  },
  async getResumes(): Promise<StudentResumeItem[]> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/resumes"));
    return Array.isArray(data) ? data : [];
  },
  async uploadResume(file: File): Promise<StudentResumeItem> {
    const form = new FormData();
    form.append("file", file);
    const { data } = await axios.post(getApiUrl("/api/v1/student/resumes/upload"), form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  async analyzeResume(resumeId: string, payload: { company_id?: string; job_description?: string }): Promise<ResumeAnalysis> {
    const { data } = await axios.post(getApiUrl(`/api/v1/student/resumes/${resumeId}/analyze`), payload);
    return data;
  },
  async deleteResume(id: string): Promise<void> {
    await axios.delete(getApiUrl(`/api/v1/student/resumes/${id}`));
  },
  async saveResumeForPlacement(id: string, placement_target?: string, is_placement_ready = true): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/student/resumes/${id}/save-for-placement`), {
      placement_target,
      is_placement_ready,
    });
  },
  async syncResumeSkills(id: string): Promise<{ added_count: number; added_skills: string[] }> {
    const { data } = await axios.post(getApiUrl(`/api/v1/student/resumes/${id}/sync-skills`));
    return data;
  },
  async getRoadmap(): Promise<RoadmapResponse> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/roadmap"));
    return data;
  },
  async generateRoadmap(career_goal: string, target_company_id?: string): Promise<RoadmapResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/roadmap/generate"), {
      career_goal,
      target_company_id: target_company_id || undefined,
    });
    return data;
  },
  async adaptRoadmap(): Promise<RoadmapResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/roadmap/adapt"));
    return data;
  },
  async updateRoadmapItem(id: string, status: "pending" | "in_progress" | "completed"): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/student/roadmap/items/${id}`), { status });
  },
  async getInterviewQuestions(category?: string): Promise<InterviewQuestion[]> {
    const qs = category && category !== "all" ? `?category=${encodeURIComponent(category)}` : "";
    const { data } = await axios.get(getApiUrl(`/api/v1/student/interviews/questions${qs}`));
    return Array.isArray(data) ? data : [];
  },
  async submitInterviewAttempt(question_id: string, answer_text: string): Promise<InterviewAttempt> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/interviews/attempts"), {
      question_id,
      answer_text,
    });
    return data;
  },
  async getInterviewAttempts(limit = 20, offset = 0): Promise<{ total: number; items: InterviewAttempt[] }> {
    const { data } = await axios.get(getApiUrl(`/api/v1/student/interviews/attempts?limit=${limit}&offset=${offset}`));
    return data;
  },
  async getMcqStats(): Promise<McqStats> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/mcqs/stats"));
    return data;
  },
  async generateMcqs(count = 5, focus_skill?: string): Promise<McqGenerateResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/mcqs/generate"), {
      count,
      focus_skill: focus_skill && focus_skill !== "auto" ? focus_skill : undefined,
    });
    return data;
  },
  async submitMcqs(answers: { attempt_id: string; selected_index: number }[]): Promise<McqSubmitResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/mcqs/submit"), { answers });
    return data;
  },
  async startVoiceAgent(count = 3, category = "all"): Promise<VoiceSessionStartResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/interview-agent/start"), {
      count,
      category,
    });
    return data;
  },
  async submitVoiceTurn(question_id: string, answer_text: string, is_last: boolean): Promise<VoiceTurnResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/interview-agent/turn"), {
      question_id,
      answer_text,
      is_last,
    });
    return data;
  },
  async startCodingChallenge(): Promise<{ challenge: CodingChallenge }> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/interview-agent/coding/start"));
    return data;
  },
  async submitCodingChallenge(
    challenge_id: string,
    code: string,
    language: "python" | "javascript"
  ): Promise<CodingSubmitResponse> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/interview-agent/coding/submit"), {
      challenge_id,
      code,
      language,
    });
    return data;
  },
  async getFinalEvaluation(
    voice_attempt_ids: string[],
    mcq_attempt_ids: string[],
    coding_attempt_id?: string | null
  ): Promise<FinalEvaluationReport> {
    const { data } = await axios.post(getApiUrl("/api/v1/student/interview-agent/final-report"), {
      voice_attempt_ids,
      mcq_attempt_ids,
      coding_attempt_id: coding_attempt_id || undefined,
    });
    return data;
  },
  async getMyMentorship(): Promise<StudentMentorshipData> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/mentorship"));
    return data;
  },
  async updateMentorshipAction(actionId: string, status: "pending" | "in_progress" | "completed"): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/student/mentorship/actions/${actionId}`), { status });
  },
  async getMyGoals(): Promise<StudentGoalItem[]> {
    const { data } = await axios.get(getApiUrl("/api/v1/student/goals"));
    return Array.isArray(data) ? data : [];
  },
  async createGoal(payload: { title: string; description?: string; category: string; target_date?: string; target_value?: string; milestones?: string[] }): Promise<void> {
    await axios.post(getApiUrl("/api/v1/student/goals"), payload);
  },
  async updateGoal(goalId: string, payload: { progress_pct?: number; status?: string; evidence_text?: string }): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/student/goals/${goalId}`), payload);
  },
  async deleteGoal(goalId: string): Promise<void> {
    await axios.delete(getApiUrl(`/api/v1/student/goals/${goalId}`));
  },
  async addGoalMilestone(goalId: string, title: string): Promise<void> {
    await axios.post(getApiUrl(`/api/v1/student/goals/${goalId}/milestones`), { title });
  },
  async toggleGoalMilestone(goalId: string, milestoneId: string, is_completed: boolean): Promise<void> {
    await axios.patch(getApiUrl(`/api/v1/student/goals/${goalId}/milestones/${milestoneId}`), { is_completed });
  },
};

export interface StudentMentorInfo {
  id: string;
  name: string;
  email: string | null;
  department: string | null;
}

export interface StudentMentorshipSession {
  id: string;
  faculty_name: string;
  scheduled_at: string | null;
  agenda: string;
  summary: string | null;
  next_follow_up_at: string | null;
  status: string;
  actions: { id: string; action_item: string; due_date: string | null; status: "pending" | "in_progress" | "completed" }[];
}

export interface StudentMentorshipData {
  mentors: StudentMentorInfo[];
  sessions: StudentMentorshipSession[];
}

export interface StudentGoalItem {
  id: string;
  title: string;
  description: string | null;
  category: string;
  target_date: string | null;
  target_value: string | null;
  progress_pct: number;
  status: string;
  evidence_text: string | null;
  milestones: { id: string; title: string; is_completed: boolean; completed_at: string | null }[];
  feedback: { id: string; faculty_name: string; comment: string; status_after: string | null; verified: boolean; created_at: string | null }[];
}
