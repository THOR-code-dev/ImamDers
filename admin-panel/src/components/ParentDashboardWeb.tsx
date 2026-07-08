import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type ChildItem = {
  id: string;
  name: string;
  code: string;
  class_id: string;
  class_name?: string;
  columns_config?: any;
  school_name?: string;
};

type TodayGrades = {
  ezber: number | null;
  yuzune: number | null;
  davranis: number | null;
  hadis: boolean | null;
  grades_data?: Record<string, any>;
  note: string | null;
} | null;

type HistoryItem = {
  date: string;
  ezber: number | null;
  yuzune: number | null;
  davranis: number | null;
  hadis: boolean | null;
  grades_data: Record<string, any>;
  attendance_status: string | null;
};

type NotificationLog = {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

type ParentDashboardWebProps = {
  userProfile: { id: string; full_name: string | null; email?: string };
  onLogout: () => void;
};

const DEFAULT_COLUMNS = [
  { key: 'ezber', label: 'Ezber', short: 'E', type: 'number', min: 0, max: 10 },
  { key: 'yuzune', label: 'Yüzüne', short: 'Y', type: 'number', min: 0, max: 10 },
  { key: 'davranis', label: 'Sınıf İçi', short: 'S', type: 'number', min: 0, max: 10 },
  { key: 'hadis', label: 'Hadis', short: 'H', type: 'boolean' }
];

export default function ParentDashboardWeb({ userProfile, onLogout }: ParentDashboardWebProps) {
  const [children, setChildren] = useState<ChildItem[]>([]);
  const [selectedChild, setSelectedChild] = useState<ChildItem | null>(null);

  const [todayGrades, setTodayGrades] = useState<TodayGrades>(null);
  const [todayAttendance, setTodayAttendance] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);

  // Form states for linking child
  const [studentCode, setStudentCode] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [linkSuccess, setLinkSuccess] = useState('');

  const [loading, setLoading] = useState(true);
  const today = new Date().toISOString().split('T')[0];

  const fetchChildren = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const { data: links, error: linkError } = await supabase
        .from('student_parents')
        .select('student_id, students(id, name, code, class_id, classes(name, columns_config, schools(name)))')
        .eq('parent_id', userProfile.id);

      if (linkError) {
        console.error('Error fetching children links:', linkError);
        return;
      }

      if (links) {
        const mapped: ChildItem[] = links.map((item: any) => ({
          id: item.students.id,
          name: item.students.name,
          code: item.students.code,
          class_id: item.students.class_id,
          class_name: item.students.classes?.name,
          columns_config: item.students.classes?.columns_config,
          school_name: item.students.classes?.schools?.name,
        }));

        setChildren(mapped);

        if (mapped.length > 0) {
          const currentChild = selectedChild ? mapped.find(c => c.id === selectedChild.id) || mapped[0] : mapped[0];
          setSelectedChild(currentChild);
          await fetchChildDetails(currentChild.id);
        } else {
          setSelectedChild(null);
        }
      }
    } catch (e) {
      console.error('fetchChildren exception:', e);
    } finally {
      setLoading(false);
    }
  };

  const markNotificationsAsRead = async (childId: string) => {
    try {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('student_id', childId)
        .eq('is_read', false);
    } catch (e) {
      console.error('Error marking notifications as read:', e);
    }
  };

  const fetchChildDetails = async (childId: string) => {
    try {
      // 1. Bugüne ait puanları çek
      const { data: gradesData } = await supabase
        .from('grades')
        .select('ezber, yuzune, davranis, hadis, grades_data, note')
        .eq('student_id', childId)
        .eq('evaluation_date', today)
        .maybeSingle();

      setTodayGrades(gradesData || null);

      // 2. Bugüne ait yoklama durumunu çek
      const { data: attData } = await supabase
        .from('attendance')
        .select('status')
        .eq('student_id', childId)
        .eq('attendance_date', today)
        .maybeSingle();

      setTodayAttendance(attData ? attData.status : null);

      // 3. Gönderilen bildirim kayıtlarını çek
      const { data: notifData } = await supabase
        .from('notifications')
        .select('id, title, message, is_read, created_at')
        .eq('student_id', childId)
        .order('created_at', { ascending: false });

      const filteredNotifs = (notifData || []).filter(
        (n: any) =>
          n.title === 'Hoca Notu' ||
          n.title === 'Hoca Notu (Eski Not)' ||
          n.title === 'Öğretmen Notu' ||
          n.title === 'Ders Durumu & Öğretmen Notu'
      );
      setNotifications(filteredNotifs);

      if (filteredNotifs.some(n => !n.is_read)) {
        await markNotificationsAsRead(childId);
      }

      // 4. Son 30 günlük geçmiş dökümü
      const { data: pastGrades } = await supabase
        .from('grades')
        .select('evaluation_date, ezber, yuzune, davranis, hadis, grades_data')
        .eq('student_id', childId)
        .order('evaluation_date', { ascending: false })
        .limit(30);

      const { data: pastAtt } = await supabase
        .from('attendance')
        .select('attendance_date, status')
        .eq('student_id', childId)
        .order('attendance_date', { ascending: false })
        .limit(30);

      const mergedMap: Record<string, HistoryItem> = {};

      (pastGrades ?? []).forEach((g: any) => {
        mergedMap[g.evaluation_date] = {
          date: g.evaluation_date,
          ezber: g.ezber,
          yuzune: g.yuzune,
          davranis: g.davranis,
          hadis: g.hadis,
          grades_data: g.grades_data || {},
          attendance_status: null
        };
      });

      (pastAtt ?? []).forEach((a: any) => {
        if (mergedMap[a.attendance_date]) {
          mergedMap[a.attendance_date].attendance_status = a.status;
        } else {
          mergedMap[a.attendance_date] = {
            date: a.attendance_date,
            ezber: null,
            yuzune: null,
            davranis: null,
            hadis: null,
            grades_data: {},
            attendance_status: a.status
          };
        }
      });

      const sortedHistory = Object.values(mergedMap).sort((a, b) => b.date.localeCompare(a.date));
      setHistory(sortedHistory);
    } catch (e) {
      console.error('fetchChildDetails exception:', e);
    }
  };

  useEffect(() => {
    fetchChildren();
  }, [userProfile.id]);

  const handleLinkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError('');
    setLinkSuccess('');

    if (!studentCode.trim() || !parentPhone.trim()) {
      setLinkError('Lütfen tüm alanları doldurun.');
      return;
    }

    setLinking(true);
    try {
      const { data: studentName, error: rpcError } = await supabase.rpc(
        'link_student_by_code',
        {
          student_code: studentCode.trim().toUpperCase(),
          parent_phone: parentPhone.trim()
        }
      );

      if (rpcError) {
        setLinkError('Eşleştirme Başarısız: ' + rpcError.message);
      } else {
        setLinkSuccess(`Talebe ${studentName} başarıyla eşleştirildi.`);
        setStudentCode('');
        setParentPhone('');
        await fetchChildren(false);
      }
    } catch (err: any) {
      setLinkError('Bir hata oluştu: ' + err.message);
    } finally {
      setLinking(false);
    }
  };



  const formatAttendanceStatus = (status: string | null) => {
    if (!status) return { text: 'Belirsiz', color: '#64748b', bg: '#f1f5f9' };
    switch (status) {
      case 'present': return { text: 'Geldi', color: '#10b981', bg: '#ecfdf5' };
      case 'absent': return { text: 'Gelmedi', color: '#f43f5e', bg: '#fff1f2' };
      case 'late': return { text: 'Geç Kaldı', color: '#f59e0b', bg: '#fffbeb' };
      case 'excused': return { text: 'İzinli', color: '#475569', bg: '#f1f5f9' };
      default: return { text: status, color: '#64748b', bg: '#f1f5f9' };
    }
  };

  const formatHistoryDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  };

  if (loading) {
    return (
      <div className="parent-layout" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ fontSize: '32px', marginBottom: '16px' }}>🕌</div>
        <div style={{ fontWeight: 'bold', color: 'var(--text-secondary)' }}>Yükleniyor...</div>
      </div>
    );
  }

  // EĞER VELİYE BAĞLI HİÇBİR TALEBE YOKSA EŞLEŞTİRME EKRANI GÖSTER
  if (children.length === 0) {
    return (
      <div className="parent-layout">
        <header className="parent-header">
          <div className="parent-header-brand">📚 DersTakip</div>
          <div className="parent-header-user" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: '800', color: 'var(--text-primary)' }}>Veli: {userProfile.full_name || 'İsimsiz'}</div>
              {userProfile.email && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{userProfile.email}</div>}
            </div>
            <div style={{ fontSize: '20px' }}>👤</div>
          </div>
          <button className="parent-header-logout" onClick={onLogout}>Çıkış</button>
        </header>
        <main className="parent-main">
          <div className="parent-add-card">
            <h3 className="parent-section-title" style={{ textAlign: 'center', marginBottom: '8px' }}>Talebe Eşleştirin</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', marginBottom: '16px', lineHeight: '1.5' }}>
              Çocuğunuzun durumunu, yoklama raporunu ve puanlarını takip edebilmek için hocasından aldığınız Talebe Kodunu girin.
            </p>

            {linkError && (
              <div style={{ color: 'var(--danger-color)', fontSize: '13px', fontWeight: '700', textAlign: 'center' }}>
                {linkError}
              </div>
            )}

            <form onSubmit={handleLinkChild} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Talebe Kodu</label>
                <input
                  type="text"
                  className="parent-add-input"
                  placeholder="Örn: STD-C5D19A"
                  value={studentCode}
                  onChange={e => setStudentCode(e.target.value)}
                  autoCapitalize="characters"
                  required
                />
              </div>

              <div>
                <label className="form-label">Telefon Numaranız</label>
                <input
                  type="text"
                  className="parent-add-input"
                  placeholder="Örn: 05555555555"
                  value={parentPhone}
                  onChange={e => setParentPhone(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="parent-add-btn" disabled={linking}>
                {linking ? 'Eşleştiriliyor...' : 'Talebiyi Eşleştir'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const activeCols = selectedChild?.columns_config || DEFAULT_COLUMNS;
  const numericCols = activeCols.filter((col: any) => col.type === 'number');
  const maxScore = numericCols.reduce((sum: number, col: any) => sum + (col.max || 10), 0);

  // Son 7 günlük gelişim datası
  const chartData = [...history]
    .filter(item => item.date <= today)
    .slice(0, 7)
    .reverse();

  return (
    <div className="parent-layout">
      <header className="parent-header">
        <div className="parent-header-brand">📚 DersTakip</div>
        <div className="parent-header-user" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: '800', color: 'var(--text-primary)' }}>Veli: {userProfile.full_name || 'İsimsiz'}</div>
            {userProfile.email && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{userProfile.email}</div>}
          </div>
          <div style={{ fontSize: '20px' }}>👤</div>
        </div>
        <button className="parent-header-logout" onClick={onLogout}>Çıkış</button>
      </header>

      <main className="parent-main">
        {/* Çocuk Seçimi */}
        {children.length > 1 && (
          <div className="parent-child-selector">
            {children.map(c => (
              <button
                key={c.id}
                className={`parent-child-chip ${selectedChild?.id === c.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedChild(c);
                  fetchChildDetails(c.id);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        {/* Talebe Bilgi Kartı */}
        {selectedChild && (
          <div className="parent-child-card">
            <div className="parent-child-name">{selectedChild.name}</div>
            <div className="parent-child-meta">
              {selectedChild.school_name || 'Okul Yükleniyor...'} · {selectedChild.class_name || 'Sınıf Yükleniyor...'} Sınıfı
            </div>
            <div className="parent-child-code">Talebe Kodu: {selectedChild.code}</div>
          </div>
        )}

        {/* Hoca Notları */}
        <div>
          <h3 className="parent-section-title">Hoca Notları 💬</h3>
          <div className="parent-notifications-container">
            {notifications.length === 0 ? (
              <div className="no-notifications" style={{ textAlign: 'center', padding: '16px 0', fontSize: '13px', color: 'var(--text-secondary)', fontStyle: 'italic', fontWeight: '500' }}>
                Gelen yeni not bulunmamaktadır.
              </div>
            ) : (
              notifications.map(notif => (
                <div key={notif.id} className={`parent-notification-item ${!notif.is_read ? 'unread' : ''}`}>
                  <div className="parent-notification-header">
                    <span className="parent-notification-title">👨‍🏫 {notif.title}</span>
                    <span className="parent-notification-time">
                      {new Date(notif.created_at).toLocaleDateString('tr-TR')} {new Date(notif.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="parent-notification-message">{notif.message}</div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Bugünkü Durumu */}
        <div>
          <h3 className="parent-section-title">Bugünkü Durumu ({formatHistoryDate(today)})</h3>
          <div className="parent-today-row">
            {/* Yoklama Durumu */}
            <div className="parent-today-card">
              <span className="parent-today-card-title">Yoklama</span>
              {todayAttendance ? (
                (() => {
                  const status = formatAttendanceStatus(todayAttendance);
                  return (
                    <div className="parent-status-badge" style={{ backgroundColor: status.bg, color: status.color }}>
                      {status.text}
                    </div>
                  );
                })()
              ) : (
                <span className="no-data-text" style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic' }}>Henüz Yoklama Alınmadı</span>
              )}
            </div>

            {/* Puanlar */}
            <div className="parent-today-card">
              <span className="parent-today-card-title">Günlük Puanlar</span>
              {todayGrades ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {activeCols.map((col: any) => {
                    const val = todayGrades.grades_data?.[col.key] !== undefined
                      ? todayGrades.grades_data[col.key]
                      : (todayGrades as any)[col.key];

                    if (col.type === 'boolean') {
                      return (
                        <div key={col.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>{col.label}:</span>
                          <span style={{ 
                            fontWeight: 'bold', 
                            color: val === true ? '#10b981' : val === false ? '#f43f5e' : '#64748b' 
                          }}>
                            {val === true ? '+' : val === false ? '−' : '·'}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div key={col.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>{col.label}:</span>
                        <span style={{ fontWeight: 'bold', color: 'var(--text-primary)' }}>
                          {val !== null && val !== undefined ? `${val}/${col.max || 10}` : '-'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className="no-data-text" style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic' }}>Henüz Puan Girilmedi</span>
              )}
            </div>
          </div>
        </div>

        {/* Günlük Hoca Notu Kartı */}
        {todayGrades?.note && (
          <div className="parent-note-card">
            <div className="parent-note-card-title">📝 Hoca Notu</div>
            <div className="parent-note-card-text">"{todayGrades.note}"</div>
          </div>
        )}

        {/* Gelişim Grafiği (Son 7 Gün) */}
        {chartData.length > 0 && (
          <div className="parent-chart-card">
            <h4 className="parent-today-card-title" style={{ marginBottom: '12px' }}>
              Gelişim Trendi ({numericCols.map((c: any) => c.label).join(' + ')})
            </h4>
            <div className="parent-chart-container">
              {chartData.map((item) => {
                const totalScore = numericCols.reduce((sum: number, col: any) => {
                  const val = item.grades_data?.[col.key] !== undefined
                    ? item.grades_data[col.key]
                    : (item as any)[col.key];
                  return sum + (typeof val === 'number' ? val : 0);
                }, 0);
                const barHeight = totalScore > 0 ? (totalScore / maxScore) * 90 : 4;
                return (
                  <div key={item.date} className="parent-chart-bar-wrapper">
                    <span className="parent-chart-bar-value">{totalScore}</span>
                    <div className="parent-chart-bar-bg">
                      <div className="parent-chart-bar-fill" style={{ height: `${barHeight}px` }} />
                    </div>
                    <span className="parent-chart-bar-label">
                      {item.date.split('-').slice(1).reverse().join('/')}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="parent-chart-legend">
              <div className="parent-chart-legend-dot" />
              <span>Günlük Toplam Başarı (Maks: {maxScore})</span>
            </div>
          </div>
        )}

        {/* Yeni Talebe Ekle */}
        <div>
          <h3 className="parent-section-title">Yeni Talebe Ekle</h3>
          <div className="parent-add-card">
            {linkError && <div style={{ color: 'var(--danger-color)', fontSize: '13px', fontWeight: '700' }}>{linkError}</div>}
            {linkSuccess && <div style={{ color: 'var(--success-color)', fontSize: '13px', fontWeight: '700' }}>{linkSuccess}</div>}

            <form onSubmit={handleLinkChild} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <input
                type="text"
                className="parent-add-input"
                placeholder="Talebe Kodu (örn: STD-E5D1A9)"
                value={studentCode}
                onChange={e => setStudentCode(e.target.value)}
                autoCapitalize="characters"
                required
              />
              <input
                type="text"
                className="parent-add-input"
                placeholder="Telefon Numaranız"
                value={parentPhone}
                onChange={e => setParentPhone(e.target.value)}
                required
              />
              <button type="submit" className="parent-add-btn" disabled={linking}>
                {linking ? 'Ekleniyor...' : 'Koda Göre Ekle'}
              </button>
            </form>
          </div>
        </div>

        {/* Geçmiş Gelişim Günlüğü */}
        <div>
          <h3 className="parent-section-title">Geçmiş Gelişim Günlüğü (Son 30 Gün)</h3>
          {history.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', fontSize: '13px', color: 'var(--text-secondary)', fontStyle: 'italic', fontWeight: '500' }}>
              Henüz geçmiş kayıt bulunmamaktadır.
            </div>
          ) : (
            history.map((item) => (
              <div key={item.date} className="parent-history-row">
                <div className="parent-history-meta">
                  <div className="parent-history-date">{formatHistoryDate(item.date)}</div>
                  {item.attendance_status && (
                    (() => {
                      const status = formatAttendanceStatus(item.attendance_status);
                      return (
                        <div className="parent-status-badge" style={{ backgroundColor: status.bg, color: status.color, fontSize: '10px', padding: '3px 8px', borderRadius: '4px', fontWeight: 'bold' }}>
                          {status.text}
                        </div>
                      );
                    })()
                  )}
                </div>
                <div className="parent-history-grades">
                  {activeCols.map((col: any) => {
                    const val = item.grades_data?.[col.key] !== undefined
                      ? item.grades_data[col.key]
                      : (item as any)[col.key];

                    if (col.type === 'boolean') {
                      return (
                        <span key={col.key} className="parent-history-grade-text">
                          {col.label}: {val === true ? '+' : val === false ? '−' : '·'}
                        </span>
                      );
                    }
                    return (
                      <span key={col.key} className="parent-history-grade-text">
                        {col.label}: {val !== null && val !== undefined ? val : '-'}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
