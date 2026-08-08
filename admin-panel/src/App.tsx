import React, { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import ParentDashboardWeb from './components/ParentDashboardWeb';
import ClassGradingWeb from './components/ClassGradingWeb';

// Types
type UserRole = 'super_admin' | 'school_admin' | 'teacher' | 'parent';

type Profile = {
  id: string;
  full_name: string | null;
  role: UserRole;
  email?: string;
  assigned_schools?: { id: string; name: string }[];
};

type School = {
  id: string;
  name: string;
  class_count?: number;
  teacher_count?: number;
};

type ClassItem = {
  id: string;
  name: string;
  school_id: string;
  school_name?: string;
  student_count?: number;
  assigned_teachers?: { id: string; name: string }[];
};

type Student = {
  id: string;
  name: string;
  code: string;
  class_id: string;
  class_name?: string;
  school_name?: string;
};

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  created_at: string;
  student_name?: string;
  student_code?: string;
  parent_name?: string;
  parent_email?: string;
  teacher_name?: string;
  class_name?: string;
  school_name?: string;
};

const ROLES = [
  { value: 'parent', label: 'Veli', color: 'badge-secondary' },
  { value: 'teacher', label: 'Öğretmen', color: 'badge-success' },
  { value: 'school_admin', label: 'Okul Müdürü', color: 'badge-info' },
  { value: 'super_admin', label: 'Süper Admin', color: 'badge-danger' },
];

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'schools' | 'users' | 'classes' | 'students' | 'notifications'>('dashboard');

  // Login Form States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');

  // Data States
  const [schools, setSchools] = useState<School[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Drill-down states
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);

  // Search & Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [userSchoolFilter, setUserSchoolFilter] = useState('');

  // Notification Filter States
  const [notifSearch, setNotifSearch] = useState('');
  const [notifSchoolFilter, setNotifSchoolFilter] = useState('');
  const [notifClassFilter, setNotifClassFilter] = useState('');
  const [notifTypeFilter, setNotifTypeFilter] = useState('');
  const [notifDateFilter, setNotifDateFilter] = useState('');

  // Credential Modal State
  const [credentialModal, setCredentialModal] = useState<Profile | null>(null);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [savingCredentials, setSavingCredentials] = useState(false);

  // Stats
  const [stats, setStats] = useState({
    schools: 0,
    classes: 0,
    teachers: 0,
    students: 0,
    notifications: 0
  });

  // Modal / Form States
  const [schoolModal, setSchoolModal] = useState(false);
  const [newSchoolName, setNewSchoolName] = useState('');
  const [savingSchool, setSavingSchool] = useState(false);

  const [userModal, setUserModal] = useState<Profile | null>(null);
  const [selectedRole, setSelectedRole] = useState<UserRole>('teacher');
  const [savingUser, setSavingUser] = useState(false);

  const [assignSchoolModal, setAssignSchoolModal] = useState<Profile | null>(null);
  const [selectedSchool, setSelectedSchool] = useState('');

  const [classModal, setClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [classSchoolId, setClassSchoolId] = useState('');
  const [savingClass, setSavingClass] = useState(false);

  const [assignClassModal, setAssignClassModal] = useState<Profile | null>(null);
  const [selectedClass, setSelectedClass] = useState('');

  const [studentModal, setStudentModal] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [studentClassId, setStudentClassId] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  // Broadcast Modal State
  const [broadcastModal, setBroadcastModal] = useState(false);
  const [broadcastScope, setBroadcastScope] = useState<'everyone' | 'school' | 'class'>('school');
  const [broadcastSchoolId, setBroadcastSchoolId] = useState('');
  const [broadcastClassId, setBroadcastClassId] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Auth Listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) {
        fetchProfile(session.user.id);
      } else {
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) {
        fetchProfile(session.user.id);
      } else {
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfile = async (uid: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, role, email')
        .eq('id', uid)
        .single();

      if (error || !data) {
        setAuthError('Kullanıcı profili alınamadı.');
        await supabase.auth.signOut();
      } else {
        const profile = data as Profile;
        if (profile.role === 'school_admin') {
          const { data: adminSchools } = await supabase
            .from('school_admins')
            .select('school_id, schools(id, name)')
            .eq('user_id', uid);
          if (adminSchools) {
            profile.assigned_schools = adminSchools.map((as: any) => ({
              id: as.schools?.id || as.school_id,
              name: as.schools?.name || ''
            }));
          }
        }
        setUserProfile(profile);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  // Fetch Dashboard Stats and Tab Data
  useEffect(() => {
    if (userProfile && (userProfile.role === 'super_admin' || userProfile.role === 'school_admin')) {
      fetchData();
    }
  }, [userProfile, activeTab]);

  const loadEnrichedNotifications = async (limitCount?: number) => {
    try {
      const query = supabase
        .from('notifications')
        .select('id, parent_id, student_id, sender_id, title, message, created_at, students(id, name, code, class_id, classes(id, name, school_id, schools(id, name)))')
        .order('created_at', { ascending: false });

      if (limitCount) {
        query.limit(limitCount);
      }

      const { data: notifData } = await query;
      if (notifData && notifData.length > 0) {
        const parentIds = Array.from(new Set(notifData.map((n: any) => n.parent_id).filter(Boolean)));
        const senderIds = Array.from(new Set(notifData.map((n: any) => n.sender_id).filter(Boolean)));

        const parentProfiles: Record<string, { name: string; email: string }> = {};
        if (parentIds.length > 0) {
          const { data: pData } = await supabase.from('profiles').select('id, full_name, email').in('id', parentIds);
          pData?.forEach((p: any) => {
            parentProfiles[p.id] = { name: p.full_name || 'Veli', email: p.email || '' };
          });
        }

        const senderProfiles: Record<string, string> = {};
        if (senderIds.length > 0) {
          const { data: sData } = await supabase.from('profiles').select('id, full_name').in('id', senderIds);
          sData?.forEach((s: any) => {
            senderProfiles[s.id] = s.full_name || '';
          });
        }

        const classIds = Array.from(new Set(notifData.map((n: any) => n.students?.class_id).filter(Boolean)));
        const classTeachersMap: Record<string, string> = {};
        if (classIds.length > 0) {
          const { data: tcData } = await supabase.from('teacher_classes').select('class_id, user_id').in('class_id', classIds);
          if (tcData && tcData.length > 0) {
            const teacherUserIds = Array.from(new Set(tcData.map((tc: any) => tc.user_id)));
            const { data: tProfiles } = await supabase.from('profiles').select('id, full_name').in('id', teacherUserIds);
            const tMap: Record<string, string> = {};
            tProfiles?.forEach((tp: any) => { tMap[tp.id] = tp.full_name || ''; });

            tcData.forEach((tc: any) => {
              const name = tMap[tc.user_id];
              if (name) {
                if (classTeachersMap[tc.class_id]) {
                  if (!classTeachersMap[tc.class_id].includes(name)) {
                    classTeachersMap[tc.class_id] += `, ${name}`;
                  }
                } else {
                  classTeachersMap[tc.class_id] = name;
                }
              }
            });
          }
        }

        const enrichedNotifs: NotificationItem[] = notifData.map((n: any) => {
          const std = n.students;
          const cls = std?.classes;
          const sch = cls?.schools;
          const parentInfo = n.parent_id ? parentProfiles[n.parent_id] : null;
          const senderName = n.sender_id ? senderProfiles[n.sender_id] : (cls?.id ? classTeachersMap[cls.id] : null);

          return {
            id: n.id,
            title: n.title,
            message: n.message,
            created_at: n.created_at,
            student_name: std?.name || '-',
            student_code: std?.code || '-',
            class_name: cls?.name || '-',
            school_name: sch?.name || '-',
            parent_name: parentInfo?.name || '-',
            parent_email: parentInfo?.email || '',
            teacher_name: senderName || 'Hoca'
          };
        });

        setNotifications(enrichedNotifs);
      } else {
        setNotifications([]);
      }

      // Also ensure classes & schools are loaded for filter dropdowns
      const { data: clList } = await supabase.from('classes').select('id, name, school_id, schools(name)').order('name');
      if (clList) setClasses(clList.map((c: any) => ({ id: c.id, name: c.name, school_id: c.school_id, school_name: c.schools?.name })));
      const { data: scList } = await supabase.from('schools').select('id, name').order('name');
      if (scList) setSchools(scList);
    } catch (e) {
      console.error('Error loading notifications:', e);
    }
  };

  const filteredNotifications = notifications.filter(n => {
    const matchesSearch = !notifSearch.trim() || 
      (n.student_name || '').toLowerCase().includes(notifSearch.toLowerCase()) ||
      (n.parent_name || '').toLowerCase().includes(notifSearch.toLowerCase()) ||
      (n.teacher_name || '').toLowerCase().includes(notifSearch.toLowerCase()) ||
      (n.message || '').toLowerCase().includes(notifSearch.toLowerCase()) ||
      (n.title || '').toLowerCase().includes(notifSearch.toLowerCase());

    const matchesSchool = !notifSchoolFilter || n.school_name === notifSchoolFilter;
    const matchesClass = !notifClassFilter || n.class_name === notifClassFilter;
    const matchesType = !notifTypeFilter || n.title === notifTypeFilter;

    let matchesDate = true;
    if (notifDateFilter) {
      const notifDate = new Date(n.created_at);
      const now = new Date();
      if (notifDateFilter === 'today') {
        matchesDate = notifDate.toDateString() === now.toDateString();
      } else if (notifDateFilter === '7days') {
        const diffDays = (now.getTime() - notifDate.getTime()) / (1000 * 3600 * 24);
        matchesDate = diffDays <= 7;
      } else if (notifDateFilter === '30days') {
        const diffDays = (now.getTime() - notifDate.getTime()) / (1000 * 3600 * 24);
        matchesDate = diffDays <= 30;
      }
    }

    return matchesSearch && matchesSchool && matchesClass && matchesType && matchesDate;
  });

  const fetchData = async () => {
    setLoadingData(true);
    try {
      if (activeTab === 'dashboard') {
        // Stats
        const { count: schoolCount } = await supabase.from('schools').select('*', { count: 'exact', head: true });
        const { count: classCount } = await supabase.from('classes').select('*', { count: 'exact', head: true });
        const { count: studentCount } = await supabase.from('students').select('*', { count: 'exact', head: true });
        const { count: teacherCount } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'teacher');
        const { count: notifCount } = await supabase.from('notifications').select('*', { count: 'exact', head: true });
        
        setStats({
          schools: schoolCount ?? 0,
          classes: classCount ?? 0,
          students: studentCount ?? 0,
          teachers: teacherCount ?? 0,
          notifications: notifCount ?? 0
        });

        // Notifications helper loader
        await loadEnrichedNotifications(5);
      }

      if (activeTab === 'schools') {
        const { data: schoolsData } = await supabase.from('schools').select('id, name').order('name');
        if (schoolsData) {
          const enriched = await Promise.all(
            schoolsData.map(async (s) => {
              const { count: clCount } = await supabase.from('classes').select('*', { count: 'exact', head: true }).eq('school_id', s.id);
              const { count: tCount } = await supabase.from('teacher_schools').select('*', { count: 'exact', head: true }).eq('school_id', s.id);
              return { ...s, class_count: clCount ?? 0, teacher_count: tCount ?? 0 };
            })
          );
          setSchools(enriched);
        }

        // Also fetch classes to support class list/drill-down inside schools
        const { data: classesData } = await supabase.from('classes').select('id, name, school_id, columns_config, days_config, schools(name)').order('name');
        if (classesData) {
          const enrichedClasses = await Promise.all(
            classesData.map(async (c: any) => {
              const { count: stdCount } = await supabase.from('students').select('*', { count: 'exact', head: true }).eq('class_id', c.id);
              const { data: tcData } = await supabase.from('teacher_classes').select('user_id').eq('class_id', c.id);
              let assigned_teachers: { id: string; name: string }[] = [];
              if (tcData && tcData.length > 0) {
                const { data: prData } = await supabase.from('profiles').select('id, full_name').in('id', tcData.map((t: any) => t.user_id));
                assigned_teachers = prData?.map((p: any) => ({ id: p.id, name: p.full_name || '' })) ?? [];
              }
              return {
                id: c.id,
                name: c.name,
                school_id: c.school_id,
                school_name: c.schools?.name,
                student_count: stdCount ?? 0,
                assigned_teachers,
                columns_config: c.columns_config,
                days_config: c.days_config
              };
            })
          );
          setClasses(enrichedClasses);
        }

        // Fetch profiles to support assigning teachers
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, role, email').order('full_name');
        if (profiles) {
          const enrichedUsers = await Promise.all(
            profiles.map(async (p) => {
              const table = p.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
              const { data: tsData } = await supabase.from(table).select('school_id').eq('user_id', p.id);
              let assigned_schools: { id: string; name: string }[] = [];
              if (tsData && tsData.length > 0) {
                const { data: scData } = await supabase.from('schools').select('id, name').in('id', tsData.map((t: any) => t.school_id));
                assigned_schools = scData ?? [];
              }
              return { ...p, assigned_schools };
            })
          );
          setUsers(enrichedUsers);
        }

        // Fetch students to support student list/drill-down inside class detail
        const { data: stdData } = await supabase.from('students').select('id, name, code, class_id, classes(name, schools(name))').order('name');
        if (stdData) {
          setStudents(stdData.map((s: any) => ({
            id: s.id,
            name: s.name,
            code: s.code,
            class_id: s.class_id,
            class_name: s.classes?.name,
            school_name: s.classes?.schools?.name
          })));
        }
      }

      if (activeTab === 'users') {
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, role, email').order('full_name');
        if (profiles) {
          const enriched = await Promise.all(
            profiles.map(async (p) => {
              const table = p.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
              const { data: tsData } = await supabase.from(table).select('school_id').eq('user_id', p.id);
              let assigned_schools: { id: string; name: string }[] = [];
              if (tsData && tsData.length > 0) {
                const { data: scData } = await supabase.from('schools').select('id, name').in('id', tsData.map((t: any) => t.school_id));
                assigned_schools = scData ?? [];
              }
              return { ...p, assigned_schools };
            })
          );
          setUsers(enriched);
        }
        // Load schools list for select modal
        const { data: scList } = await supabase.from('schools').select('id, name').order('name');
        if (scList) setSchools(scList);
      }

      if (activeTab === 'classes') {
        const { data: classesData } = await supabase.from('classes').select('id, name, school_id, schools(name)').order('name');
        if (classesData) {
          const enriched = await Promise.all(
            classesData.map(async (c: any) => {
              const { count: stdCount } = await supabase.from('students').select('*', { count: 'exact', head: true }).eq('class_id', c.id);
              // Get assigned teachers
              const { data: tcData } = await supabase.from('teacher_classes').select('user_id').eq('class_id', c.id);
              let assigned_teachers: { id: string; name: string }[] = [];
              if (tcData && tcData.length > 0) {
                const { data: prData } = await supabase.from('profiles').select('id, full_name').in('id', tcData.map((t: any) => t.user_id));
                assigned_teachers = prData?.map((p: any) => ({ id: p.id, name: p.full_name || '' })) ?? [];
              }
              return {
                id: c.id,
                name: c.name,
                school_id: c.school_id,
                school_name: c.schools?.name,
                student_count: stdCount ?? 0,
                assigned_teachers
              };
            })
          );
          setClasses(enriched);
        }
        // Load schools list for select modal
        const { data: scList } = await supabase.from('schools').select('id, name').order('name');
        if (scList) setSchools(scList);
      }

      if (activeTab === 'students') {
        const { data: stdData } = await supabase.from('students').select('id, name, code, class_id, classes(name, schools(name))').order('name');
        if (stdData) {
          setStudents(stdData.map((s: any) => ({
            id: s.id,
            name: s.name,
            code: s.code,
            class_id: s.class_id,
            class_name: s.classes?.name,
            school_name: s.classes?.schools?.name
          })));
        }
        // Load classes for add student modal and filters
        const { data: clList } = await supabase.from('classes').select('id, name, school_id, schools(name)').order('name');
        if (clList) {
          setClasses(clList.map((c: any) => ({
            id: c.id,
            name: c.name,
            school_id: c.school_id,
            school_name: c.schools?.name
          })));
        }
        // Load schools for filters
        const { data: scList } = await supabase.from('schools').select('id, name').order('name');
        if (scList) setSchools(scList);
      }

      if (activeTab === 'notifications') {
        await loadEnrichedNotifications();
      }

    } catch (e) {
      console.error('Data Fetch Error:', e);
    } finally {
      setLoadingData(false);
    }
  };

  // Auth Operations
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError('Giriş başarısız: ' + error.message);
      }
    } catch (err: any) {
      setAuthError('Giriş hatası: ' + err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      setAuthError('Lütfen tüm alanları doldurun.');
      return;
    }
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email: email,
        password: password,
        options: {
          data: {
            full_name: fullName.trim(),
            role: 'parent',
          }
        }
      });
      if (error) {
        setAuthError('Kayıt başarısız: ' + error.message);
      } else {
        alert('Kayıt Başarılı. Hesabınız oluşturuldu. Şimdi giriş yapabilirsiniz.');
        setIsSignUp(false);
        setFullName('');
      }
    } catch (err: any) {
      setAuthError('Kayıt hatası: ' + err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  // CRUD Operations
  const handleAddSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSchoolName.trim()) return;
    setSavingSchool(true);
    try {
      const { error } = await supabase.from('schools').insert({ name: newSchoolName.trim() });
      if (error) alert('Hata: ' + error.message);
      else {
        setNewSchoolName('');
        setSchoolModal(false);
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingSchool(false);
    }
  };

  const handleDeleteSchool = async (id: string, name: string) => {
    if (confirm(`"${name}" okulunu silmek istediğinize emin misiniz? (Bağlı sınıflar ve öğrenciler de silinecektir)`)) {
      const { error } = await supabase.from('schools').delete().eq('id', id);
      if (error) alert('Okul silinemedi: ' + error.message);
      else fetchData();
    }
  };

  const handleUpdateUserRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userModal) return;
    setSavingUser(true);
    try {
      const { error } = await supabase.from('profiles').update({ role: selectedRole }).eq('id', userModal.id);
      if (error) alert('Hata: ' + error.message);
      else {
        setUserModal(null);
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingUser(false);
    }
  };

  const handleAssignSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSchoolModal || !selectedSchool) return;
    setSavingUser(true);
    const table = assignSchoolModal.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
    try {
      const { error } = await supabase.from(table).insert({ user_id: assignSchoolModal.id, school_id: selectedSchool });
      if (error) {
        if (error.code === '23505') alert('Bu kullanıcı zaten bu okula atanmış.');
        else alert('Hata: ' + error.message);
      } else {
        setAssignSchoolModal(null);
        setSelectedSchool('');
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingUser(false);
    }
  };

  const handleRemoveSchool = async (user: Profile, schoolId: string, schoolName: string) => {
    if (confirm(`"${user.full_name}" kullanıcısının "${schoolName}" okulu atamasını kaldırmak istiyor musunuz?`)) {
      const table = user.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
      const { error } = await supabase.from(table).delete().eq('user_id', user.id).eq('school_id', schoolId);
      if (error) alert('Atama silinemedi: ' + error.message);
      else fetchData();
    }
  };

  const handleDeleteUser = async (id: string, name: string) => {
    if (confirm(`"${name || 'İsimsiz'}" kullanıcısını tamamen silmek istediğinize emin misiniz?\nBu işlem geri alınamaz ve kullanıcının tüm verileri silinir.`)) {
      setLoadingData(true);
      try {
        const { error } = await supabase.rpc('delete_user_by_admin', { target_user_id: id });
        if (error) {
          alert('Hata: ' + error.message);
        } else {
          fetchData();
        }
      } catch (err: any) {
        alert('Hata: ' + err.message);
      } finally {
        setLoadingData(false);
      }
    }
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credentialModal) return;
    setSavingCredentials(true);
    try {
      const { error } = await supabase.rpc('update_user_by_admin', {
        target_user_id: credentialModal.id,
        new_email: newEmailInput.trim() || null,
        new_password: newPasswordInput.trim() || null
      });

      if (error) {
        alert('Hata: ' + error.message);
      } else {
        alert('Kullanıcı bilgileri başarıyla güncellendi.');
        setCredentialModal(null);
        setNewEmailInput('');
        setNewPasswordInput('');
        fetchData();
      }
    } catch (err: any) {
      alert('Hata: ' + err.message);
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleCopyStudentCode = (studentName: string, studentCode: string) => {
    const textToCopy = `${studentName} - ${studentCode}`;
    navigator.clipboard.writeText(textToCopy)
      .then(() => {
        alert(`Panoya Kopyalandı: "${textToCopy}"`);
      })
      .catch(err => {
        console.error('Kopyalama hatası:', err);
      });
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim() || !classSchoolId) return;
    setSavingClass(true);
    try {
      const { error } = await supabase.from('classes').insert({ name: newClassName.trim(), school_id: classSchoolId });
      if (error) alert('Hata: ' + error.message);
      else {
        setNewClassName('');
        setClassSchoolId('');
        setClassModal(false);
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingClass(false);
    }
  };

  const handleDeleteClass = async (id: string, name: string) => {
    if (confirm(`"${name}" sınıfını silmek istediğinize emin misiniz?`)) {
      const { error } = await supabase.from('classes').delete().eq('id', id);
      if (error) alert('Hata: ' + error.message);
      else fetchData();
    }
  };

  const handleAssignClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignClassModal || !selectedClass) return;
    setSavingUser(true);
    try {
      const { error } = await supabase.from('teacher_classes').insert({ user_id: assignClassModal.id, class_id: selectedClass });
      if (error) {
        if (error.code === '23505') alert('Bu öğretmen zaten bu sınıfa atanmış.');
        else alert('Hata: ' + error.message);
      } else {
        setAssignClassModal(null);
        setSelectedClass('');
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingUser(false);
    }
  };

  const handleRemoveClass = async (user: Profile, classId: string, className: string) => {
    if (confirm(`"${user.full_name}" öğretmeninin "${className}" sınıfı atamasını kaldırmak istiyor musunuz?`)) {
      const { error } = await supabase.from('teacher_classes').delete().eq('user_id', user.id).eq('class_id', classId);
      if (error) alert('Atama silinemedi: ' + error.message);
      else fetchData();
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim() || !studentClassId) return;
    setSavingStudent(true);
    try {
      const { error } = await supabase.from('students').insert({ name: newStudentName.trim(), class_id: studentClassId });
      if (error) alert('Hata: ' + error.message);
      else {
        setNewStudentName('');
        setStudentClassId('');
        setStudentModal(false);
        fetchData();
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (id: string, name: string) => {
    if (confirm(`"${name}" öğrencisini silmek istediğinize emin misiniz? (Öğrencinin yoklama ve not geçmişi de tamamen silinecektir)`)) {
      const { error } = await supabase.from('students').delete().eq('id', id);
      if (error) alert('Öğrenci silinemedi: ' + error.message);
      else fetchData();
    }
  };

  // Filter students based on search term, school filter, and class filter
  const filteredStudents = students.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          s.code.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesSchool = !schoolFilter || s.school_name === schoolFilter;
    const matchesClass = !classFilter || s.class_id === classFilter;
    return matchesSearch && matchesSchool && matchesClass;
  });

  // Filter users based on search term, role filter, and school filter
  const filteredUsers = users.filter(u => {
    const matchesSearch = (u.full_name || '').toLowerCase().includes(userSearchTerm.toLowerCase()) ||
                          (u.email || '').toLowerCase().includes(userSearchTerm.toLowerCase());
    const matchesRole = !roleFilter || u.role === roleFilter;
    const matchesSchool = !userSchoolFilter || (u.assigned_schools && u.assigned_schools.some(s => s.id === userSchoolFilter));
    return matchesSearch && matchesRole && matchesSchool;
  });

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) {
      alert('Lütfen duyuru başlığı ve mesajını doldurun.');
      return;
    }

    setSendingBroadcast(true);
    try {
      let targetParents: { parent_id: string; student_id?: string }[] = [];

      if (broadcastScope === 'everyone') {
        const { data: pData } = await supabase.from('profiles').select('id').eq('role', 'parent');
        if (pData) {
          targetParents = pData.map(p => ({ parent_id: p.id }));
        }
      } else if (broadcastScope === 'school') {
        const targetSchoolId = broadcastSchoolId || (userProfile?.assigned_schools?.[0]?.id || schools[0]?.id);
        if (!targetSchoolId) {
          alert('Lütfen bir okul seçin.');
          setSendingBroadcast(false);
          return;
        }
        const { data: schoolClasses } = await supabase.from('classes').select('id').eq('school_id', targetSchoolId);
        const classIds = schoolClasses?.map(c => c.id) || [];
        if (classIds.length > 0) {
          const { data: stdData } = await supabase.from('students').select('id').in('class_id', classIds);
          const studentIds = stdData?.map(s => s.id) || [];
          if (studentIds.length > 0) {
            const { data: pLinks } = await supabase.from('student_parents').select('parent_id, student_id').in('student_id', studentIds);
            if (pLinks) targetParents = pLinks;
          }
        }
      } else if (broadcastScope === 'class') {
        const targetClassId = broadcastClassId || classes[0]?.id;
        if (!targetClassId) {
          alert('Lütfen bir sınıf seçin.');
          setSendingBroadcast(false);
          return;
        }
        const { data: stdData } = await supabase.from('students').select('id').eq('class_id', targetClassId);
        const studentIds = stdData?.map(s => s.id) || [];
        if (studentIds.length > 0) {
          const { data: pLinks } = await supabase.from('student_parents').select('parent_id, student_id').in('student_id', studentIds);
          if (pLinks) targetParents = pLinks;
        }
      }

      if (targetParents.length === 0) {
        alert('Seçilen kapsama ait bildirim gönderilecek veli bulunamadı.');
        setSendingBroadcast(false);
        return;
      }

      const uniqueTargetsMap: Record<string, any> = {};
      targetParents.forEach(t => {
        const key = `${t.parent_id}-${t.student_id || ''}`;
        if (!uniqueTargetsMap[key]) {
          uniqueTargetsMap[key] = {
            sender_id: userProfile?.id,
            parent_id: t.parent_id,
            student_id: t.student_id || null,
            title: broadcastTitle.trim(),
            message: broadcastMessage.trim(),
            is_read: false
          };
        }
      });

      const toInsert = Object.values(uniqueTargetsMap);

      const { error } = await supabase.from('notifications').insert(toInsert);
      if (error) {
        alert('Duyuru gönderilemedi: ' + error.message);
      } else {
        alert(`Duyuru başarıyla ${toInsert.length} veliye gönderildi ve bildirimler tetiklendi!`);
        setBroadcastModal(false);
        setBroadcastTitle('');
        setBroadcastMessage('');
        fetchData();
      }
    } catch (err: any) {
      alert('Hata: ' + err.message);
    } finally {
      setSendingBroadcast(false);
    }
  };

  // Rendering Loading Screen
  if (loading) {
    return (
      <div style={{ display: 'flex', height: '100vh', justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div style={{ fontSize: '32px' }}>🕌</div>
          <div style={{ fontSize: '18px', fontWeight: 'bold', color: '#1e293b' }}>Yönetici Paneli Yükleniyor...</div>
        </div>
      </div>
    );
  }

  // Rendering Login Screen if not authenticated
  if (!session || !userProfile) {
    return (
      <div className="login-page">
        <div className="login-card">
          <div style={{ fontSize: '48px', textAlign: 'center', display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>📚</div>
          <h1 className="login-title">DersTakip</h1>
          <p className="login-subtitle">{isSignUp ? 'Veli Kayıt Ol' : 'PC Yönetim Paneli Giriş'}</p>
          
          <form onSubmit={isSignUp ? handleSignUp : handleLogin}>
            {isSignUp && (
              <div className="form-group">
                <label className="form-label">Ad Soyad</label>
                <input 
                  type="text" 
                  className="form-control" 
                  placeholder="Adınız Soyadınız" 
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label className="form-label">E-posta</label>
              <input 
                type="email" 
                className="form-control" 
                placeholder="ornek@okul.com" 
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </div>
            
            <div className="form-group">
              <label className="form-label">Şifre</label>
              <input 
                type="password" 
                className="form-control" 
                placeholder="Parolanız" 
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
              />
            </div>

            {authError && (
              <div style={{ color: 'var(--danger-color)', fontSize: '13px', fontWeight: '600', marginBottom: '16px', textAlign: 'center' }}>
                {authError}
              </div>
            )}

            <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px' }} disabled={authLoading}>
              {authLoading ? (isSignUp ? 'Kaydediliyor...' : 'Giriş Yapılıyor...') : (isSignUp ? 'Kayıt Ol (Veli)' : 'Giriş Yap')}
            </button>
          </form>

          <div className="toggle-auth-container" style={{ marginTop: '16px', textAlign: 'center' }}>
            <a 
              href="#" 
              className="toggle-auth-link" 
              onClick={(e) => {
                e.preventDefault();
                setIsSignUp(!isSignUp);
                setAuthError('');
              }}
              style={{ fontSize: '13px', color: 'var(--primary-color)', fontWeight: '700', textDecoration: 'none' }}
            >
              {isSignUp ? 'Zaten hesabınız var mı? Giriş Yapın' : 'Veli misiniz? Buradan Kayıt Olun'}
            </a>
          </div>
          
          <p style={{ fontSize: '11px', color: '#64748b', textAlign: 'center', marginTop: '24px', lineHeight: '1.5' }}>
            {isSignUp ? 'Kaydolan veliler talebe koduyla çocuklarını eşleştirebilir.' : 'Bu panele Süper Admin, Okul Müdürü ve Veliler giriş yapabilir.'}
          </p>
        </div>
      </div>
    );
  }

  // Rendering Veli Paneli if role is parent
  if (userProfile.role === 'parent') {
    return (
      <ParentDashboardWeb userProfile={userProfile} onLogout={handleLogout} />
    );
  }

  // Rendering Permission Denied Screen if role is not super_admin or school_admin
  if (userProfile.role !== 'super_admin' && userProfile.role !== 'school_admin') {
    return (
      <div className="login-page">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>🛑</div>
          <h1 className="login-title" style={{ color: 'var(--danger-color)' }}>Yetkisiz Erişim</h1>
          <p className="login-subtitle">Giriş yetkiniz bulunmamaktadır.</p>
          <p style={{ fontSize: '14px', color: '#475569', marginBottom: '24px' }}>
            Bu yönetim paneline yalnızca Süper Admin veya Okul Müdürü kullanıcıları erişebilir. Profiliniz şu anda <strong>{userProfile.role}</strong> olarak tanımlıdır.
          </p>
          <button className="btn btn-secondary" onClick={handleLogout} style={{ width: '100%' }}>
            Çıkış Yap ve Geri Dön
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-container">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span>📚</span> DersTakip
        </div>
        <nav className="sidebar-menu">
          <a className={`sidebar-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <span>📊</span> Dashboard
          </a>
          <a className={`sidebar-item ${activeTab === 'schools' ? 'active' : ''}`} onClick={() => {
            setActiveTab('schools');
            setSelectedSchoolId(null);
            setSelectedClassId(null);
          }}>
            <span>🏫</span> Okullar
          </a>
          <a className={`sidebar-item ${activeTab === 'users' ? 'active' : ''}`} onClick={() => {
            setActiveTab('users');
            setSelectedSchoolId(null);
            setSelectedClassId(null);
          }}>
            <span>👥</span> Kullanıcılar
          </a>
          <a className={`sidebar-item ${activeTab === 'students' ? 'active' : ''}`} onClick={() => {
            setActiveTab('students');
            setSelectedSchoolId(null);
            setSelectedClassId(null);
          }}>
            <span>🎓</span> Talebeler
          </a>
          <a className={`sidebar-item ${activeTab === 'notifications' ? 'active' : ''}`} onClick={() => setActiveTab('notifications')}>
            <span>🔔</span> Bildirim Geçmişi
          </a>
        </nav>
        <div className="sidebar-footer">
          <a className="sidebar-item" onClick={handleLogout} style={{ color: 'var(--danger-color)', backgroundColor: 'transparent' }}>
            <span>🚪</span> Çıkış Yap
          </a>
        </div>
      </aside>

      {/* Main Wrapper */}
      <div className="main-wrapper">
        <header className="topbar">
          <h2 className="topbar-title">
            {activeTab === 'dashboard' && 'Yönetim Paneli Özet'}
            {activeTab === 'schools' && 'Okul Yönetimi'}
            {activeTab === 'users' && 'Kullanıcı & Rol Yönetimi'}
            {activeTab === 'classes' && 'Sınıf Yönetimi'}
            {activeTab === 'students' && 'Talebe Yönetimi'}
            {activeTab === 'notifications' && 'Gönderilen Bildirim Raporları'}
          </h2>
          <div className="user-profile">
            <div className="user-info">
              <div className="user-name">{userProfile.full_name || (userProfile.role === 'super_admin' ? 'Süper Admin' : 'Okul Müdürü')}</div>
              <div className="user-role">{userProfile.role === 'super_admin' ? 'Süper Yönetici' : 'Okul Müdürü'}</div>
            </div>
            <div style={{ width: '40px', height: '40px', borderRadius: '50%', backgroundColor: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '16px', color: '#475569' }}>
              {userProfile.role === 'super_admin' ? 'SA' : 'OM'}
            </div>
          </div>
        </header>

        <main className="main-content">
          {loadingData ? (
            <div style={{ display: 'flex', height: '200px', justifyContent: 'center', alignItems: 'center' }}>
              <div style={{ fontSize: '15px', color: 'var(--text-secondary)' }}>Veriler Yükleniyor...</div>
            </div>
          ) : (
            <>
              {/* TAB 1: DASHBOARD */}
              {activeTab === 'dashboard' && (
                <>
                  <div className="card-grid">
                    <div className="stat-card">
                      <div>
                        <div className="stat-label">Toplam Okul</div>
                        <div className="stat-value">{stats.schools}</div>
                      </div>
                      <div className="stat-icon-wrapper" style={{ backgroundColor: '#eff6ff', color: '#3b82f6' }}>🏫</div>
                    </div>
                    <div className="stat-card">
                      <div>
                        <div className="stat-label">Toplam Sınıf</div>
                        <div className="stat-value">{stats.classes}</div>
                      </div>
                      <div className="stat-icon-wrapper" style={{ backgroundColor: '#f0fdf4', color: '#10b981' }}>📂</div>
                    </div>
                    <div className="stat-card">
                      <div>
                        <div className="stat-label">Aktif Hoca</div>
                        <div className="stat-value">{stats.teachers}</div>
                      </div>
                      <div className="stat-icon-wrapper" style={{ backgroundColor: '#fffbeb', color: '#f59e0b' }}>👥</div>
                    </div>
                    <div className="stat-card">
                      <div>
                        <div className="stat-label">Toplam Talebe</div>
                        <div className="stat-value">{stats.students}</div>
                      </div>
                      <div className="stat-icon-wrapper" style={{ backgroundColor: '#fef2f2', color: '#ef4444' }}>🎓</div>
                    </div>
                  </div>

                  <div className="table-card">
                    <div className="table-header">
                      <h3 className="table-title">Son Gönderilen 5 Veli Bildirimi</h3>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button className="btn btn-primary btn-sm" onClick={() => {
                          if (schools.length > 0) setBroadcastSchoolId(schools[0].id);
                          if (classes.length > 0) setBroadcastClassId(classes[0].id);
                          setBroadcastModal(true);
                        }}>📢 Toplu Duyuru Gönder</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('notifications')}>Tümünü & Filtreleri Gör</button>
                      </div>
                    </div>
                    <div className="table-container">
                      <table>
                        <thead>
                          <tr>
                            <th>Gönderen Hoca</th>
                            <th>Talebe</th>
                            <th>Alıcı Veli</th>
                            <th>Sınıf / Okul</th>
                            <th>Mesaj Raporu</th>
                            <th>Tarih</th>
                          </tr>
                        </thead>
                        <tbody>
                          {notifications.slice(0, 5).map((n) => (
                            <tr key={n.id}>
                              <td style={{ fontWeight: '600', color: 'var(--primary-color)' }}>👨‍🏫 {n.teacher_name || 'Hoca'}</td>
                              <td style={{ fontWeight: 'bold' }}>🎓 {n.student_name || '-'}</td>
                              <td>👨‍👩‍👧 {n.parent_name || '-'}</td>
                              <td><span className="badge badge-info">{n.class_name || '-'}</span> <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>({n.school_name || '-'})</span></td>
                              <td>
                                <strong>{n.title}:</strong> <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{n.message}</span>
                              </td>
                              <td style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                {new Date(n.created_at).toLocaleString('tr-TR')}
                              </td>
                            </tr>
                          ))}
                          {notifications.length === 0 && (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Henüz gönderilmiş bir bildirim bulunmuyor.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 2: SCHOOLS */}
              {activeTab === 'schools' && (
                <>
                  {/* 1. LEVEL: SCHOOLS LIST */}
                  {!selectedSchoolId && (
                    <>
                      {userProfile.role === 'super_admin' && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '20px' }}>
                          <button className="btn btn-primary" onClick={() => setSchoolModal(true)}>+ Okul Ekle</button>
                        </div>
                      )}

                      <div className="table-card">
                        <div className="table-container">
                          <table>
                            <thead>
                              <tr>
                                <th>Okul Adı</th>
                                <th>Toplam Sınıf</th>
                                <th>Aktif Öğretmen</th>
                                {userProfile.role === 'super_admin' && <th style={{ textAlign: 'right' }}>İşlemler</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {schools.map((s) => (
                                <tr key={s.id}>
                                  <td style={{ fontWeight: 'bold', cursor: 'pointer', color: 'var(--primary-color)' }} onClick={() => setSelectedSchoolId(s.id)}>
                                    🏫 {s.name}
                                  </td>
                                  <td><span className="badge badge-info">{s.class_count} Sınıf</span></td>
                                  <td><span className="badge badge-success">{s.teacher_count} Öğretmen</span></td>
                                  {userProfile.role === 'super_admin' && (
                                    <td style={{ textAlign: 'right' }}>
                                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteSchool(s.id, s.name)}>Sil</button>
                                    </td>
                                  )}
                                </tr>
                              ))}
                              {schools.length === 0 && (
                                <tr>
                                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Kayıtlı okul bulunamadı.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}

                  {/* 2. LEVEL: CLASSES LIST (drill down inside school) */}
                  {selectedSchoolId && !selectedClassId && (() => {
                    const currentSchool = schools.find(s => s.id === selectedSchoolId);
                    const schoolClasses = classes.filter(c => c.school_id === selectedSchoolId);
                    return (
                      <>
                        <div className="breadcrumb">
                          <span className="breadcrumb-link" onClick={() => setSelectedSchoolId(null)}>Okullar</span>
                          <span className="breadcrumb-separator">/</span>
                          <span>{currentSchool?.name || 'Okul Detayı'}</span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                          <button className="btn btn-secondary" onClick={() => setSelectedSchoolId(null)}>← Okul Listesine Dön</button>
                          <button className="btn btn-primary" onClick={() => {
                            setClassSchoolId(selectedSchoolId);
                            setClassModal(true);
                          }}>+ Sınıf Ekle</button>
                        </div>

                        <div className="table-card">
                          <div className="table-container">
                            <table>
                              <thead>
                                <tr>
                                  <th>Sınıf Adı</th>
                                  <th>Öğrenci Sayısı</th>
                                  <th>Atanmış Öğretmenler</th>
                                  <th style={{ textAlign: 'right' }}>İşlemler</th>
                                </tr>
                              </thead>
                              <tbody>
                                {schoolClasses.map((c) => (
                                  <tr key={c.id}>
                                    <td style={{ fontWeight: 'bold', cursor: 'pointer', color: 'var(--primary-color)' }} onClick={() => setSelectedClassId(c.id)}>
                                      📂 {c.name}
                                    </td>
                                    <td><span className="badge badge-info">{c.student_count} Öğrenci</span></td>
                                    <td>
                                      {c.assigned_teachers && c.assigned_teachers.length > 0 ? (
                                        c.assigned_teachers.map(t => (
                                          <span className="tag" key={t.id}>
                                            {t.name}
                                            <span className="tag-remove" onClick={() => handleRemoveClass({ id: t.id, full_name: t.name, role: 'teacher' }, c.id, c.name)}>✕</span>
                                          </span>
                                        ))
                                      ) : (
                                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Öğretmen atanmamış</span>
                                      )}
                                    </td>
                                    <td style={{ textAlign: 'right' }}>
                                      <div style={{ display: 'inline-flex', gap: '8px' }}>
                                        <button className="btn btn-primary btn-sm" onClick={() => {
                                          const teachersList = users.filter(u => u.role === 'teacher');
                                          if (teachersList.length === 0) {
                                            alert('Atanabilecek öğretmen rolünde kullanıcı bulunmuyor.');
                                            return;
                                          }
                                          setSelectedClass(c.id);
                                          setAssignClassModal({ id: teachersList[0].id, full_name: teachersList[0].full_name, role: 'teacher' });
                                        }}>Öğretmen Ata</button>
                                        <button className="btn btn-danger btn-sm" onClick={() => handleDeleteClass(c.id, c.name)}>Sil</button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                                {schoolClasses.length === 0 && (
                                  <tr>
                                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Bu okula bağlı sınıf bulunmamaktadır.</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* 3. LEVEL: CLASS GRADING & STUDENTS MANAGEMENT */}
                  {selectedSchoolId && selectedClassId && (
                    <ClassGradingWeb 
                      classId={selectedClassId} 
                      supabase={supabase} 
                      onBack={() => setSelectedClassId(null)} 
                      fetchData={fetchData}
                    />
                  )}
                </>
              )}

              {/* TAB 3: USERS */}
              {activeTab === 'users' && (
                <>
                  {/* Users Search & Filter Bar */}
                  <div className="filter-bar">
                    <div className="filter-item filter-item-search">
                      <label className="form-label">Kullanıcı Ara</label>
                      <input 
                        type="text" 
                        className="form-control" 
                        placeholder="İsim veya e-posta ile ara..." 
                        value={userSearchTerm}
                        onChange={e => setUserSearchTerm(e.target.value)}
                      />
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Rol Filtresi</label>
                      <select 
                        className="form-control" 
                        value={roleFilter}
                        onChange={e => setRoleFilter(e.target.value)}
                      >
                        <option value="">Tüm Roller</option>
                        {ROLES.map(r => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Yetkili Olduğu Okul</label>
                      <select 
                        className="form-control" 
                        value={userSchoolFilter}
                        onChange={e => setUserSchoolFilter(e.target.value)}
                      >
                        <option value="">Tüm Okullar</option>
                        {schools.map(s => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="table-card">
                    <div className="table-container">
                      <table>
                        <thead>
                          <tr>
                            <th>Kullanıcı Adı</th>
                            <th>E-posta</th>
                            <th>Rol</th>
                            <th>Yetkili Olduğu Okullar</th>
                            <th style={{ textAlign: 'right' }}>İşlemler</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredUsers.map((u) => {
                            const r = ROLES.find(item => item.value === u.role) || ROLES[0];
                            return (
                              <tr key={u.id}>
                                <td style={{ fontWeight: 'bold' }}>{u.full_name || 'İsimsiz Kullanıcı'}</td>
                                <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{u.email || '-'}</td>
                                <td>
                                  <span className={`badge ${r.color}`}>{r.label}</span>
                                </td>
                                <td>
                                  {u.assigned_schools && u.assigned_schools.length > 0 ? (
                                    u.assigned_schools.map(s => (
                                      <span className="tag" key={s.id}>
                                        {s.name}
                                        <span className="tag-remove" onClick={() => handleRemoveSchool(u, s.id, s.name)}>✕</span>
                                      </span>
                                    ))
                                  ) : (
                                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Okul atanmamış</span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', gap: '8px' }}>
                                    {(userProfile.role === 'super_admin' || (u.role !== 'super_admin' && u.role !== 'school_admin')) && (
                                      <>
                                        <button className="btn btn-secondary btn-sm" title="Kimlik Bilgilerini Düzenle" onClick={() => {
                                          setNewEmailInput(u.email || '');
                                          setNewPasswordInput('');
                                          setCredentialModal(u);
                                        }}>👁️ Kimlik</button>
                                        <button className="btn btn-secondary btn-sm" onClick={() => {
                                          setSelectedRole(u.role);
                                          setUserModal(u);
                                        }}>Rol Değiştir</button>
                                        {(u.role === 'teacher' || (u.role === 'school_admin' && userProfile.role === 'super_admin')) && (
                                          <button className="btn btn-primary btn-sm" onClick={() => {
                                            setSelectedSchool(schools[0]?.id || '');
                                            setAssignSchoolModal(u);
                                          }}>Okul Ata</button>
                                        )}
                                        <button className="btn btn-danger btn-sm" onClick={() => handleDeleteUser(u.id, u.full_name || '')}>Sil</button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredUsers.length === 0 && (
                            <tr>
                              <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Aranan kriterlere uygun kullanıcı bulunamadı.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 5: STUDENTS */}
              {activeTab === 'students' && (
                <>
                  {/* Search & Filter Bar */}
                  <div className="filter-bar">
                    <div className="filter-item filter-item-search">
                      <label className="form-label">Talebe Ara</label>
                      <input 
                        type="text" 
                        className="form-control" 
                        placeholder="İsim veya kod ile ara..." 
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                      />
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Okul Filtresi</label>
                      <select 
                        className="form-control" 
                        value={schoolFilter}
                        onChange={e => {
                          setSchoolFilter(e.target.value);
                          setClassFilter(''); // Reset class filter when school changes
                        }}
                      >
                        <option value="">Tüm Okullar</option>
                        {schools.map(s => (
                          <option key={s.id} value={s.name}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Sınıf Filtresi</label>
                      <select 
                        className="form-control" 
                        value={classFilter}
                        onChange={e => setClassFilter(e.target.value)}
                      >
                        <option value="">Tüm Sınıflar</option>
                        {classes
                          .filter(c => !schoolFilter || c.school_name === schoolFilter)
                          .map(c => (
                            <option key={c.id} value={c.id}>{c.name} ({c.school_name})</option>
                          ))
                        }
                      </select>
                    </div>
                    <div>
                      <button className="btn btn-primary" onClick={() => {
                        if (classes.length === 0) {
                          alert('Talebe eklemek için önce en az bir sınıf oluşturmalısınız.');
                          return;
                        }
                        setStudentClassId(classes[0].id);
                        setStudentModal(true);
                      }}>+ Yeni Talebe Ekle</button>
                    </div>
                  </div>

                  <div className="table-card">
                    <div className="table-container">
                      <table>
                        <thead>
                          <tr>
                            <th>Talebe Adı</th>
                            <th>Talebe Kodu (Veli Eşleştirme)</th>
                            <th>Sınıfı</th>
                            <th>Okulu</th>
                            <th style={{ textAlign: 'right' }}>İşlemler</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredStudents.map((s) => (
                            <tr key={s.id}>
                              <td style={{ fontWeight: 'bold' }}>{s.name}</td>
                              <td>
                                <code 
                                  onClick={() => handleCopyStudentCode(s.name, s.code)}
                                  style={{ backgroundColor: '#f1f5f9', padding: '4px 8px', borderRadius: '4px', fontWeight: 'bold', fontSize: '13px', color: '#3b82f6', cursor: 'pointer', border: '1px dashed #3b82f6', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                  title="Kopyalamak için tıklayın (İsim - Kod)"
                                >
                                  {s.code} 📋
                                </code>
                              </td>
                              <td>{s.class_name || '-'}</td>
                              <td>{s.school_name || '-'}</td>
                              <td style={{ textAlign: 'right' }}>
                                <button className="btn btn-danger btn-sm" onClick={() => handleDeleteStudent(s.id, s.name)}>Sil</button>
                              </td>
                            </tr>
                          ))}
                          {filteredStudents.length === 0 && (
                            <tr>
                              <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Aranan kriterlere uygun öğrenci bulunamadı.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 6: NOTIFICATIONS */}
              {activeTab === 'notifications' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
                    <h3 style={{ margin: 0, fontSize: '18px', color: '#1e293b', fontWeight: 'bold' }}>Gönderilen Bildirim Raporları & Duyurular</h3>
                    <button className="btn btn-primary" onClick={() => {
                      if (schools.length > 0) setBroadcastSchoolId(schools[0].id);
                      if (classes.length > 0) setBroadcastClassId(classes[0].id);
                      setBroadcastModal(true);
                    }}>
                      📢 Toplu Duyuru & Bildirim Gönder
                    </button>
                  </div>

                  {/* Search & Filter Bar */}
                  <div className="filter-bar">
                    <div className="filter-item filter-item-search">
                      <label className="form-label">Arama (Hoca, Talebe, Veli, Mesaj)</label>
                      <input 
                        type="text" 
                        className="form-control" 
                        placeholder="İsim, mesaj veya başlık ile ara..." 
                        value={notifSearch}
                        onChange={e => setNotifSearch(e.target.value)}
                      />
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Okul Filtresi</label>
                      <select 
                        className="form-control" 
                        value={notifSchoolFilter}
                        onChange={e => {
                          setNotifSchoolFilter(e.target.value);
                          setNotifClassFilter('');
                        }}
                      >
                        <option value="">Tüm Okullar</option>
                        {schools.map(s => (
                          <option key={s.id} value={s.name}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Sınıf Filtresi</label>
                      <select 
                        className="form-control" 
                        value={notifClassFilter}
                        onChange={e => setNotifClassFilter(e.target.value)}
                      >
                        <option value="">Tüm Sınıflar</option>
                        {classes
                          .filter(c => !notifSchoolFilter || c.school_name === notifSchoolFilter)
                          .map(c => (
                            <option key={c.id} value={c.name}>{c.name} ({c.school_name})</option>
                          ))
                        }
                      </select>
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Bildirim Tipi</label>
                      <select 
                        className="form-control" 
                        value={notifTypeFilter}
                        onChange={e => setNotifTypeFilter(e.target.value)}
                      >
                        <option value="">Tüm Tipler</option>
                        <option value="Yoklama Bilgilendirmesi">Yoklama Bilgilendirmesi</option>
                        <option value="Hoca Notu">Hoca Notu</option>
                      </select>
                    </div>
                    <div className="filter-item">
                      <label className="form-label">Tarih Aralığı</label>
                      <select 
                        className="form-control" 
                        value={notifDateFilter}
                        onChange={e => setNotifDateFilter(e.target.value)}
                      >
                        <option value="">Tüm Zamanlar</option>
                        <option value="today">Bugün</option>
                        <option value="7days">Son 7 Gün</option>
                        <option value="30days">Son 30 Gün</option>
                      </select>
                    </div>
                  </div>

                  <div className="table-card">
                    <div className="table-header">
                      <h3 className="table-title">Gönderilen Bildirim Raporları ({filteredNotifications.length})</h3>
                    </div>
                    <div className="table-container">
                      <table>
                        <thead>
                          <tr>
                            <th>Gönderen Hoca</th>
                            <th>İlgili Talebe</th>
                            <th>Alıcı Veli</th>
                            <th>Sınıf / Okul</th>
                            <th>Bildirim Tipi & Mesaj</th>
                            <th>Gönderilme Tarihi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredNotifications.map((n) => (
                            <tr key={n.id}>
                              <td style={{ fontWeight: '600', color: 'var(--primary-color)' }}>
                                👨‍🏫 {n.teacher_name || 'Hoca'}
                              </td>
                              <td>
                                <div style={{ fontWeight: 'bold' }}>🎓 {n.student_name || '-'}</div>
                                {n.student_code && (
                                  <div style={{ fontSize: '11px', color: '#64748b' }}>Kod: {n.student_code}</div>
                                )}
                              </td>
                              <td>
                                <div style={{ fontWeight: '600' }}>👨‍👩‍👧 {n.parent_name || '-'}</div>
                                {n.parent_email && (
                                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{n.parent_email}</div>
                                )}
                              </td>
                              <td>
                                <div><span className="badge badge-info">{n.class_name || '-'}</span></div>
                                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>🏫 {n.school_name || '-'}</div>
                              </td>
                              <td>
                                <div style={{ marginBottom: '4px' }}>
                                  <span className={`badge ${n.title === 'Hoca Notu' ? 'badge-success' : 'badge-primary'}`}>
                                    {n.title}
                                  </span>
                                </div>
                                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                                  {n.message}
                                </div>
                              </td>
                              <td style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                {new Date(n.created_at).toLocaleString('tr-TR')}
                              </td>
                            </tr>
                          ))}
                          {filteredNotifications.length === 0 && (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                                Filtrelere uygun gönderilmiş bildirim bulunmamaktadır.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </main>
      </div>

      {/* MODAL 1: ADD SCHOOL */}
      {schoolModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Yeni Okul Ekle</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setSchoolModal(false)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleAddSchool}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Okul Adı</label>
                  <input 
                    type="text" 
                    className="form-control" 
                    placeholder="Örn: Fatih Anadolu İmam Hatip Lisesi" 
                    value={newSchoolName}
                    onChange={e => setNewSchoolName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSchoolModal(false)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingSchool}>
                  {savingSchool ? 'Ekleniyor...' : 'Ekle'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: CHANGE ROLE */}
      {userModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Kullanıcı Rolü Değiştir</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setUserModal(null)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleUpdateUserRole}>
              <div className="modal-body">
                <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                  <strong>{userModal.full_name || 'İsimsiz'}</strong> isimli kullanıcının yetki grubunu güncelleyin:
                </p>
                <div className="form-group">
                  <label className="form-label">Yeni Rol</label>
                  <select 
                    className="form-control" 
                    value={selectedRole}
                    onChange={e => setSelectedRole(e.target.value as UserRole)}
                  >
                    {ROLES.filter(r => {
                      if (userProfile.role === 'school_admin') {
                        return r.value === 'teacher' || r.value === 'parent';
                      }
                      return true;
                    }).map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setUserModal(null)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingUser}>
                  {savingUser ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ASSIGN SCHOOL */}
      {assignSchoolModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Okula Ata</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setAssignSchoolModal(null)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleAssignSchool}>
              <div className="modal-body">
                <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                  <strong>{assignSchoolModal.full_name}</strong> adlı kullanıcıya yetkili okul ekleyin:
                </p>
                <div className="form-group">
                  <label className="form-label">Okul Seçin</label>
                  <select 
                    className="form-control" 
                    value={selectedSchool}
                    onChange={e => setSelectedSchool(e.target.value)}
                    required
                  >
                    <option value="">Seçiniz...</option>
                    {schools.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAssignSchoolModal(null)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingUser || !selectedSchool}>
                  {savingUser ? 'Atanıyor...' : 'Ata'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: ADD CLASS */}
      {classModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Yeni Sınıf Ekle</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setClassModal(false)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleAddClass}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Sınıf Adı</label>
                  <input 
                    type="text" 
                    className="form-control" 
                    placeholder="Örn: 5-A, Hafızlık 2 vb." 
                    value={newClassName}
                    onChange={e => setNewClassName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Bağlı Olduğu Okul</label>
                  <select 
                    className="form-control" 
                    value={classSchoolId}
                    onChange={e => setClassSchoolId(e.target.value)}
                    required
                  >
                    {schools.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setClassModal(false)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingClass || !classSchoolId}>
                  {savingClass ? 'Ekleniyor...' : 'Ekle'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: ASSIGN CLASS TO TEACHER */}
      {assignClassModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Sınıf Seç</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setAssignClassModal(null)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleAssignClass}>
              <div className="modal-body">
                <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                  Öğretmen <strong>{assignClassModal.full_name}</strong> için yetkili sınıf atayın:
                </p>
                <div className="form-group">
                  <label className="form-label">Öğretmen Seçin</label>
                  <select 
                    className="form-control" 
                    value={assignClassModal.id}
                    onChange={e => {
                      const u = users.find(x => x.id === e.target.value);
                      if (u) setAssignClassModal(u);
                    }}
                    required
                  >
                    {users.filter(u => u.role === 'teacher').map(t => (
                      <option key={t.id} value={t.id}>{t.full_name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Sınıf Seçin</label>
                  <select 
                    className="form-control" 
                    value={selectedClass}
                    onChange={e => setSelectedClass(e.target.value)}
                    required
                  >
                    <option value="">Seçiniz...</option>
                    {classes.map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.school_name})</option>
                    ))}
                  </select>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAssignClassModal(null)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingUser || !selectedClass}>
                  {savingUser ? 'Atanıyor...' : 'Ata'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: ADD STUDENT */}
      {studentModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Yeni Öğrenci Ekle</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setStudentModal(false)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleAddStudent}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Öğrenci Adı Soyadı</label>
                  <input 
                    type="text" 
                    className="form-control" 
                    placeholder="Örn: Ahmet Yılmaz" 
                    value={newStudentName}
                    onChange={e => setNewStudentName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Sınıfı</label>
                  <select 
                    className="form-control" 
                    value={studentClassId}
                    onChange={e => setStudentClassId(e.target.value)}
                    required
                  >
                    {classes.map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.school_name})</option>
                    ))}
                  </select>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setStudentModal(false)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingStudent || !studentClassId}>
                  {savingStudent ? 'Ekleniyor...' : 'Ekle'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 7: EDIT USER CREDENTIALS (EMAIL & PASSWORD) */}
      {credentialModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <header className="modal-header">
              <h3 className="modal-title">Giriş Bilgilerini Düzenle (👁️)</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setCredentialModal(null)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleUpdateCredentials}>
              <div className="modal-body">
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px', lineHeight: '1.4' }}>
                  <strong>{credentialModal.full_name || 'Kullanıcı'}</strong> adlı kullanıcının e-posta adresini ve şifresini güncelleyin. 
                  <br />
                  <span style={{ color: 'var(--danger-color)', fontWeight: 'bold' }}>Not:</span> Güvenlik sebebiyle mevcut şifreler veritabanında şifrelenmiş olarak saklanır ve geri okunamaz. Şifreyi değiştirmek için yeni bir şifre girmeniz yeterlidir.
                </p>
                <div className="form-group">
                  <label className="form-label">E-posta Adresi</label>
                  <input 
                    type="email" 
                    className="form-control" 
                    placeholder="ornek@okul.com" 
                    value={newEmailInput}
                    onChange={e => setNewEmailInput(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Yeni Şifre Belirle (Boş bırakılırsa değişmez)</label>
                  <input 
                    type="password" 
                    className="form-control" 
                    placeholder="En az 6 karakterli yeni şifre" 
                    value={newPasswordInput}
                    onChange={e => setNewPasswordInput(e.target.value)}
                    minLength={6}
                  />
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setCredentialModal(null)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={savingCredentials}>
                  {savingCredentials ? 'Güncelleniyor...' : 'Bilgileri Güncelle'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
      {/* MODAL: BROADCAST ANNOUNCEMENT */}
      {broadcastModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '560px' }}>
            <header className="modal-header">
              <h3 className="modal-title">📢 Toplu Duyuru & Bildirim Gönder</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setBroadcastModal(false)} style={{ minWidth: 'auto', padding: '4px 8px' }}>✕</button>
            </header>
            <form onSubmit={handleSendBroadcast}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Duyuru Kapsamı (Hedef)</label>
                  <select 
                    className="form-control"
                    value={broadcastScope}
                    onChange={(e: any) => {
                      setBroadcastScope(e.target.value);
                      if (e.target.value === 'school' && schools.length > 0) {
                        setBroadcastSchoolId(schools[0].id);
                      }
                      if (e.target.value === 'class' && classes.length > 0) {
                        setBroadcastClassId(classes[0].id);
                      }
                    }}
                  >
                    {userProfile?.role === 'super_admin' && (
                      <option value="everyone">🌐 Tüm Uygulama (Sisteme Kayıtlı Tüm Veliler)</option>
                    )}
                    <option value="school">🏫 Okul Geneli (Seçilen Okuldaki Tüm Veliler)</option>
                    <option value="class">📂 Sınıf Geneli (Seçilen Sınıftaki Veliler)</option>
                  </select>
                </div>

                {broadcastScope === 'school' && (
                  <div className="form-group">
                    <label className="form-label">Hedef Okul</label>
                    <select 
                      className="form-control"
                      value={broadcastSchoolId}
                      onChange={e => setBroadcastSchoolId(e.target.value)}
                      required
                    >
                      <option value="">Okul Seçin...</option>
                      {schools.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {broadcastScope === 'class' && (
                  <div className="form-group">
                    <label className="form-label">Hedef Sınıf</label>
                    <select 
                      className="form-control"
                      value={broadcastClassId}
                      onChange={e => setBroadcastClassId(e.target.value)}
                      required
                    >
                      <option value="">Sınıf Seçin...</option>
                      {classes.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.school_name})</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Duyuru Başlığı</label>
                  <input 
                    type="text" 
                    className="form-control"
                    placeholder="Örn: Velilerimizin Dikkatine / Okul Genel Duyurusu"
                    value={broadcastTitle}
                    onChange={e => setBroadcastTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Duyuru Mesajı</label>
                  <textarea 
                    className="form-control"
                    rows={4}
                    placeholder="İletilecek duyuru mesajını buraya yazın..."
                    value={broadcastMessage}
                    onChange={e => setBroadcastMessage(e.target.value)}
                    required
                    style={{ resize: 'vertical' }}
                  />
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setBroadcastModal(false)}>İptal</button>
                <button type="submit" className="btn btn-primary" disabled={sendingBroadcast}>
                  {sendingBroadcast ? 'Gönderiliyor...' : '📢 Duyuruyu Gönder'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
