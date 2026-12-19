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
  bio: string | null;
  skills: StudentSkillItem[];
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

export interface ResumeAnalysis {
  target: string;
  score_label: string;
  keyword_coverage_pct: number;
  matched_keywords: string[];
  missing_keywords: string[];
  missing_sections: string[];
  suggestions: string[];
  analyzed_at: string;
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

export interface RoadmapResponse {
  roadmap: { id: string; career_goal: string; updated_at: string | null } | null;
  available_goals: string[];
  progress_pct: number;
  completed_count?: number;
  total_count?: number;
  items: RoadmapItem[];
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
};
