"""Idempotent seed script for AURA Student & Faculty Portals.

Seeds realistic campus accounts, faculty-student assignments, academic records,
faculty-marked attendance, skills, resumes, learning roadmaps, mock interviews,
goals, early warnings, mentorship sessions, and notifications.

Safe to run multiple times — checks existing records before inserting.
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.dirname(SCRIPT_DIR)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import bcrypt  # noqa: E402
from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.models import Operator  # noqa: E402
import app.student_models as sm  # noqa: E402
import app.faculty_models as fm  # noqa: E402


def _hash(pwd: str) -> str:
    return bcrypt.hashpw(pwd.encode(), bcrypt.gensalt(rounds=12)).decode()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def seed_portals() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # 1. Ensure faculty account exists
        faculty = db.query(Operator).filter(Operator.username == "faculty").first()
        if not faculty:
            faculty = Operator(
                username="faculty",
                password_hash=_hash("faculty123"),
                full_name="Dr. Meenakshi Sundaram",
                email="faculty@aura.edu",
                department="Computer Science & Engineering",
                phone="+91-98400-11223",
                role="faculty",
                is_active=True,
            )
            db.add(faculty)
            db.flush()

        # 2. Ensure realistic student accounts exist
        student_specs = [
            ("student", "student123", "Kavitha Rajendran", "student@aura.edu", "AI & Data Science", "22AID014", 3, 6, 8.65, "AI / ML Engineer", "CS501 DBMS", 5),
            ("arjun", "student123", "Arjun Karthik", "arjun@aura.edu", "Computer Science & Engineering", "22CSE009", 4, 7, 9.10, "Software Engineer", "CS501 DBMS", 5),
            ("priya", "student123", "Priya Dharshini", "priya@aura.edu", "Information Technology", "22IT027", 3, 6, 7.80, "Full-Stack Developer", "CS502 Operating Systems", 5),
            ("rohan", "student123", "Rohan Deshmukh", "rohan@aura.edu", "Computer Science & Engineering", "22CSE042", 3, 6, 5.75, "Cloud / DevOps Engineer", "CS503 Computer Networks", 5),
        ]

        students: dict[str, Operator] = {}
        for uname, pwd, full_name, email, dept, roll, yr, sem, cgpa, goal, course, c_sem in student_specs:
            op = db.query(Operator).filter(Operator.username == uname).first()
            if not op:
                op = Operator(
                    username=uname,
                    password_hash=_hash(pwd),
                    full_name=full_name,
                    email=email,
                    department=dept,
                    phone=f"+91-98400-{10000 + len(students) * 111}",
                    role="student",
                    is_active=True,
                )
                db.add(op)
                db.flush()
            students[uname] = op

            # Profile
            prof = db.query(sm.StudentProfile).filter(sm.StudentProfile.operator_id == op.id).first()
            if not prof:
                db.add(sm.StudentProfile(
                    operator_id=op.id,
                    roll_number=roll,
                    year=yr,
                    semester=sem,
                    academic_period="2026-27 Odd",
                    current_cgpa=cgpa,
                    career_goal=goal,
                    bio=f"Undergraduate student in {dept} focusing on {goal}.",
                ))

            # Faculty-student assignment
            assigned = db.query(fm.FacultyStudentAssignment).filter(
                fm.FacultyStudentAssignment.faculty_id == faculty.id,
                fm.FacultyStudentAssignment.student_id == op.id,
                fm.FacultyStudentAssignment.is_active.is_(True),
            ).first()
            if not assigned:
                db.add(fm.FacultyStudentAssignment(
                    faculty_id=faculty.id,
                    student_id=op.id,
                    course_name=course,
                    semester=c_sem,
                    is_active=True,
                ))

        db.flush()

        # 3. Academic records (multiple semesters for GPA trend charts)
        acad_data = {
            "student": [
                (4, "CS401", "Data Structures", 4, 84, 80, 8.5),
                (4, "CS402", "Discrete Mathematics", 3, 81, 78, 8.2),
                (5, "CS501", "DBMS", 4, 88, 86, 9.0),
                (5, "CS502", "Operating Systems", 4, 85, 82, 8.6),
                (6, "AI601", "Machine Learning", 4, 90, 88, 9.1),
            ],
            "arjun": [
                (4, "CS401", "Data Structures", 4, 92, 91, 9.5),
                (5, "CS501", "DBMS", 4, 90, 88, 9.0),
                (5, "CS502", "Operating Systems", 4, 89, 87, 8.9),
                (6, "CS601", "System Design", 4, 91, 89, 9.0),
            ],
            "priya": [
                (4, "CS401", "Data Structures", 4, 76, 74, 7.6),
                (5, "CS501", "DBMS", 4, 79, 77, 8.0),
                (5, "CS502", "Operating Systems", 4, 75, 72, 7.8),
            ],
            "rohan": [
                (4, "CS401", "Data Structures", 4, 52, 48, 5.5),
                (5, "CS501", "DBMS", 4, 56, 51, 5.8),
                (5, "CS503", "Computer Networks", 4, 54, 49, 5.9),
            ],
        }
        for uname, rows in acad_data.items():
            op = students[uname]
            for sem, code, name, credits, internal, external, gp in rows:
                exists = db.query(sm.AcademicRecord).filter(
                    sm.AcademicRecord.operator_id == op.id,
                    sm.AcademicRecord.semester == sem,
                    sm.AcademicRecord.subject_code == code,
                ).first()
                if not exists:
                    db.add(sm.AcademicRecord(
                        operator_id=op.id,
                        semester=sem,
                        subject_code=code,
                        subject_name=name,
                        credits=credits,
                        internal_marks=internal,
                        external_marks=external,
                        grade_point=gp,
                        entry_source="faculty_imported",
                    ))

        # 4. Attendance records (faculty-marked across >85%, 75-85%, <75% buckets)
        att_data = {
            "student": [(5, "DBMS", 40, 36), (5, "Operating Systems", 36, 32), (6, "Machine Learning", 30, 27)],
            "arjun": [(5, "DBMS", 40, 38), (5, "Operating Systems", 36, 35)],
            "priya": [(5, "DBMS", 40, 32), (5, "Operating Systems", 36, 29)],
            "rohan": [(5, "DBMS", 40, 24), (5, "Computer Networks", 38, 25)],
        }
        for uname, rows in att_data.items():
            op = students[uname]
            for sem, subj, held, attended in rows:
                exists = db.query(sm.AttendanceRecord).filter(
                    sm.AttendanceRecord.operator_id == op.id,
                    sm.AttendanceRecord.semester == sem,
                    sm.AttendanceRecord.subject_name == subj,
                ).first()
                if not exists:
                    db.add(sm.AttendanceRecord(
                        operator_id=op.id,
                        semester=sem,
                        subject_name=subj,
                        classes_held=held,
                        classes_attended=attended,
                        entry_source="faculty_marked",
                    ))

        # 5. Skills
        skill_data = {
            "student": [("Python", "advanced"), ("Machine Learning", "intermediate"), ("SQL", "intermediate"), ("FastAPI", "intermediate")],
            "arjun": [("Java", "advanced"), ("Data Structures", "advanced"), ("Algorithms", "advanced"), ("PostgreSQL", "intermediate"), ("Docker", "intermediate")],
            "priya": [("React", "advanced"), ("TypeScript", "intermediate"), ("Node.js", "intermediate"), ("SQL", "beginner")],
            "rohan": [("Linux", "intermediate"), ("Git", "intermediate")],
        }
        for uname, rows in skill_data.items():
            op = students[uname]
            for sname, prof in rows:
                exists = db.query(sm.StudentSkill).filter(
                    sm.StudentSkill.operator_id == op.id,
                    sm.StudentSkill.skill_name == sname,
                ).first()
                if not exists:
                    db.add(sm.StudentSkill(operator_id=op.id, skill_name=sname, proficiency=prof, source="self"))

        # 6. Resumes + Reviews
        resumes_seed = [
            ("student", "Kavitha_AI_Resume_2026.pdf", ["Python", "Machine Learning", "SQL", "FastAPI"], ["B.Tech AI & Data Science — CGPA 8.65"], ["Certifications"], {"target": "Zoho — ML Engineer", "score_label": "Heuristic Keyword Match (Not an Official ATS Score)", "keyword_coverage_pct": 75.0}),
            ("arjun", "Arjun_SWE_Resume_2026.pdf", ["Java", "Data Structures", "Algorithms", "PostgreSQL", "Docker"], ["B.Tech CSE — CGPA 9.10"], [], {"target": "Google — SDE", "score_label": "Heuristic Keyword Match (Not an Official ATS Score)", "keyword_coverage_pct": 83.3}),
            ("priya", "Priya_FullStack_Resume_2026.pdf", ["React", "TypeScript", "Node.js", "SQL"], ["B.Tech IT — CGPA 7.80"], ["Experience / Internships"], {"target": "Freshworks — Full-Stack", "score_label": "Heuristic Keyword Match (Not an Official ATS Score)", "keyword_coverage_pct": 66.7}),
        ]
        for uname, fname, skills, edu, missing, analysis in resumes_seed:
            op = students[uname]
            existing_r = db.query(sm.StudentResume).filter(sm.StudentResume.operator_id == op.id).first()
            if not existing_r:
                r = sm.StudentResume(
                    operator_id=op.id,
                    original_filename=fname,
                    storage_filename=f"seed_{uname}_resume.pdf",
                    size_bytes=142800,
                    sha256="0" * 64,
                    text_extracted=True,
                    extracted_text=f"Resume for {op.full_name}. Skills: {', '.join(skills)}.",
                    extracted_skills=skills,
                    extracted_education=edu,
                    missing_sections=missing,
                    last_analysis=analysis,
                )
                db.add(r)
                db.flush()
                if uname == "arjun":
                    db.add(fm.ResumeReview(
                        resume_id=r.id,
                        faculty_id=faculty.id,
                        status="approved",
                        comments="Strong project metrics and crisp DSA section. Ready for placement drives.",
                        suggestions="Add system design project latency numbers if available.",
                    ))

        # 7. Learning Roadmaps + Milestones + Guidance
        roadmaps_seed = [
            ("student", "AI / ML Engineer", [
                ("Python and Java", "Python, NumPy & Pandas Pipelines", 1, False, "completed"),
                ("Machine Learning", "Supervised Learning & Cross-Validation", 2, False, "completed"),
                ("Machine Learning", "Gradient Boosting & Neural Networks", 3, True, "in_progress"),
                ("Cloud and DevOps", "Model Packaging with Docker & FastAPI", 4, True, "pending"),
            ]),
            ("arjun", "Software Engineer", [
                ("Data Structures and Algorithms", "Trees, Graphs & DP", 1, False, "completed"),
                ("DBMS", "Indexing & Transactions", 2, False, "completed"),
                ("Operating Systems", "Processes, Threads & Deadlocks", 3, False, "completed"),
            ]),
            ("rohan", "Cloud / DevOps Engineer", [
                ("Operating Systems", "Linux Administration & Shell Scripting", 1, False, "pending"),
                ("Cloud and DevOps", "Docker Images & Compose", 2, True, "pending"),
                ("Cloud and DevOps", "Kubernetes Core Concepts", 3, True, "pending"),
            ]),
        ]
        for uname, goal, items in roadmaps_seed:
            op = students[uname]
            rm = db.query(sm.LearningRoadmap).filter(sm.LearningRoadmap.operator_id == op.id).first()
            if not rm:
                rm = sm.LearningRoadmap(operator_id=op.id, career_goal=goal)
                db.add(rm)
                db.flush()
                for dom, topic, wk, is_gap, st in items:
                    db.add(sm.LearningProgress(
                        roadmap_id=rm.id,
                        operator_id=op.id,
                        domain=dom,
                        topic=topic,
                        target_week=wk,
                        is_skill_gap=is_gap,
                        status=st,
                    ))
                if uname == "student":
                    db.add(fm.LearningGuidanceNote(
                        student_id=op.id,
                        faculty_id=faculty.id,
                        roadmap_id=rm.id,
                        recommendation="Prioritize Docker containerization and SHAP explainability projects before campus drives.",
                        resource_title="Docker & FastAPI Deployment Guide",
                    ))

        # 8. Mock Interviews + Faculty Evaluation
        interview_seed = [
            ("student", "dbms", "dbms-01", "What are the ACID properties in a relational database, and why is each important?", "Atomicity ensures all-or-nothing transactions, Consistency enforces constraints, Isolation separates concurrent transactions, and Durability persists committed data. For example, bank transfers use rollback on failure.", 88.0, True),
            ("arjun", "dsa", "dsa-01", "How would you detect a cycle in a singly linked list in O(1) extra space?", "Use Floyd's slow and fast pointers. Move slow by 1 and fast by 2; if they meet there is a cycle. Handle null or single-node edge cases. Time O(n), space O(1).", 92.0, False),
            ("priya", "os", "os-01", "What is the difference between a process and a thread?", "A process has its own isolated memory address space while threads share the process memory and are lightweight to context switch.", 72.0, False),
        ]
        for uname, cat, qid, qtxt, ans, score, add_eval in interview_seed:
            op = students[uname]
            exists = db.query(sm.MockInterviewAttempt).filter(sm.MockInterviewAttempt.operator_id == op.id).first()
            if not exists:
                att = sm.MockInterviewAttempt(
                    operator_id=op.id,
                    category=cat,
                    question_id=qid,
                    question_text=qtxt,
                    answer_text=ans,
                    rubric_score=score,
                    max_score=100.0,
                    feedback_json={"rubric_score": score, "evaluation_note": "Simulated rubric feedback for practice only."},
                )
                db.add(att)
                db.flush()
                if add_eval:
                    db.add(fm.InterviewEvaluation(
                        attempt_id=att.id,
                        faculty_id=faculty.id,
                        technical_score=9.0,
                        problem_solving_score=8.5,
                        communication_score=8.5,
                        logical_thinking_score=9.0,
                        confidence_score=8.0,
                        feedback="Clear explanation with a strong bank-transfer example. Briefly mention isolation levels next time.",
                        recommended_topics="SQL Isolation Levels, MVCC",
                    ))

        # 9. Student Goals + Milestones + Feedback
        goals_seed = [
            ("student", "Complete Applied ML Capstone Project", "project", 75.0, "awaiting_review", "GitHub repo with XGBoost + SHAP evaluation pushed."),
            ("arjun", "Solve 150 DSA Problems", "dsa", 100.0, "completed", "Completed 150 tagged problems across arrays, trees, graphs, and DP."),
            ("priya", "Deploy Full-Stack React + FastAPI App", "project", 45.0, "in_progress", "Frontend complete; connecting JWT endpoints."),
            ("rohan", "Earn Docker & Linux Basics Badge", "certification", 10.0, "delayed", "Started module 1."),
        ]
        for uname, title, cat, pct, status, ev in goals_seed:
            op = students[uname]
            exists = db.query(fm.StudentGoal).filter(fm.StudentGoal.student_id == op.id).first()
            if not exists:
                g = fm.StudentGoal(
                    student_id=op.id,
                    title=title,
                    description=f"Development goal for {op.full_name}.",
                    category=cat,
                    target_date=_utcnow() + timedelta(days=21),
                    progress_pct=pct,
                    status=status,
                    evidence_text=ev,
                )
                db.add(g)
                db.flush()
                db.add(fm.StudentGoalMilestone(goal_id=g.id, title="Initial plan & setup", is_completed=True, completed_at=_utcnow()))
                db.add(fm.StudentGoalMilestone(goal_id=g.id, title="Core implementation / practice", is_completed=(pct >= 75)))
                if uname == "arjun":
                    db.add(fm.GoalFeedback(goal_id=g.id, faculty_id=faculty.id, comment="Consistent daily problem solving verified.", status_after="completed", verified=True))

        # 10. Early Warnings (derived from Rohan's real low attendance/GPA/missing resume)
        rohan = students["rohan"]
        if not db.query(fm.StudentEarlyWarning).filter(fm.StudentEarlyWarning.student_id == rohan.id).first():
            db.add(fm.StudentEarlyWarning(
                student_id=rohan.id,
                category="attendance",
                severity="high",
                rule_key="att_below_75",
                reason="Recorded attendance is 62.8% (below 75% threshold).",
                evidence_json={"attendance_pct": 62.8, "attended": 49, "held": 78},
                recommended_action="Schedule a check-in to understand absences and plan catch-up attendance.",
                status="active",
            ))
            db.add(fm.StudentEarlyWarning(
                student_id=rohan.id,
                category="academic",
                severity="medium",
                rule_key="cgpa_below_6",
                reason="Recorded CGPA is 5.73 (below 6.0 academic support threshold).",
                evidence_json={"cgpa": 5.73},
                recommended_action="Review difficult subjects (DBMS, CN) and arrange peer tutoring.",
                status="active",
            ))
            db.add(fm.StudentEarlyWarning(
                student_id=rohan.id,
                category="placement",
                severity="low",
                rule_key="missing_resume",
                reason="No resume has been uploaded yet.",
                evidence_json={"resume_count": 0},
                recommended_action="Encourage uploading a draft PDF resume for feedback.",
                status="active",
            ))

        # 11. Mentorship Sessions (including private faculty-only notes)
        if not db.query(fm.MentorshipSession).filter(fm.MentorshipSession.faculty_id == faculty.id).first():
            s1 = fm.MentorshipSession(
                student_id=students["rohan"].id,
                faculty_id=faculty.id,
                scheduled_at=_utcnow() + timedelta(days=2),
                agenda="Attendance recovery plan & DBMS revision check-in",
                private_notes="Student mentioned commute issues; check in privately next week.",
                status="scheduled",
            )
            s2 = fm.MentorshipSession(
                student_id=students["student"].id,
                faculty_id=faculty.id,
                scheduled_at=_utcnow() - timedelta(days=5),
                agenda="Capstone architecture & ML placement prep review",
                summary="Reviewed XGBoost + SHAP pipeline; ready for mock interview evaluation.",
                private_notes="Strong candidate for AI/ML shortlist.",
                status="completed",
            )
            db.add_all([s1, s2])
            db.flush()
            db.add(fm.MentorshipAction(
                session_id=s1.id,
                student_id=students["rohan"].id,
                action_item="Attend all DBMS and CN lab sessions for the next 2 weeks",
                due_date=_utcnow() + timedelta(days=14),
                shared_with_student=True,
            ))

        # 12. Student Notifications
        for uname, title, msg, cat in [
            ("student", "Internal Assessment II Schedule", "CS501 DBMS and AI601 ML assessments begin next Monday.", "deadline"),
            ("student", "Resume Review Pending", "Dr. Meenakshi Sundaram will review Kavitha_AI_Resume_2026.pdf shortly.", "placement"),
            ("rohan", "Attendance Threshold Advisory", "Your current attendance (62.8%) is below 75%. Please attend the upcoming mentorship session.", "academic"),
        ]:
            op = students[uname]
            exists = db.query(sm.StudentNotification).filter(
                sm.StudentNotification.operator_id == op.id,
                sm.StudentNotification.title == title,
            ).first()
            if not exists:
                db.add(sm.StudentNotification(operator_id=op.id, title=title, message=msg, category=cat, due_date=_utcnow() + timedelta(days=5)))

        db.commit()
        print("[AURA] Student & Faculty Portal realistic seed data applied successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_portals()
