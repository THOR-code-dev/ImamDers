import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';

import BroadcastModal from '../../components/BroadcastModal';

type ClassItem = {
    id: string;
    name: string;
    school_name?: string;
};

export default function TeacherDashboard() {
    const { user } = useAuth();
    const [classes, setClasses] = useState<ClassItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [broadcastModalVisible, setBroadcastModalVisible] = useState(false);

    const fetchClasses = async () => {
        setLoading(true);
        // Öğretmenin atandığı sınıfları getir
        const { data, error } = await supabase
            .from('teacher_classes')
            .select('class_id, classes(id, name, schools(name))')
            .eq('user_id', user?.id);

        if (data) {
            const mapped = data.map((item: any) => ({
                id: item.classes.id,
                name: item.classes.name,
                school_name: item.classes.schools?.name,
            }));
            setClasses(mapped);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchClasses();
    }, []);

    const renderItem = ({ item }: { item: ClassItem }) => (
        <TouchableOpacity
            style={styles.card}
            onPress={() => router.push(`/(app)/class/${item.id}`)}
        >
            <View>
                <Text style={styles.cardTitle}>{item.name}</Text>
                {item.school_name && <Text style={styles.schoolName}>{item.school_name}</Text>}
            </View>
            <Text style={styles.cardSubtitle}>Sınıfa Git →</Text>
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            {/* Broadcast Action Button */}
            <TouchableOpacity 
                style={styles.broadcastBtn}
                onPress={() => setBroadcastModalVisible(true)}
            >
                <Text style={styles.broadcastBtnText}>📢 Toplu Duyuru Gönder</Text>
            </TouchableOpacity>

            {loading && classes.length === 0 ? (
                <ActivityIndicator size="large" color="#4f46e5" style={{ marginTop: 20 }} />
            ) : (
                <FlatList
                    data={classes}
                    keyExtractor={(item) => item.id}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContainer}
                    refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchClasses} tintColor="#4f46e5" colors={["#4f46e5"]} />}
                    ListEmptyComponent={
                        <Text style={styles.emptyText}>Henüz bir sınıf atanmamış.</Text>
                    }
                />
            )}

            <BroadcastModal
                visible={broadcastModalVisible}
                onClose={() => setBroadcastModalVisible(false)}
                userRole="teacher"
                userId={user?.id}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc' },
    broadcastBtn: {
        backgroundColor: '#4f46e5',
        marginHorizontal: 16,
        marginTop: 16,
        paddingVertical: 14,
        borderRadius: 14,
        alignItems: 'center',
        shadowColor: '#4f46e5',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 3,
    },
    broadcastBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
    listContainer: { padding: 16 },
    card: {
        backgroundColor: 'white',
        padding: 20,
        borderRadius: 16,
        marginBottom: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.03,
        shadowRadius: 12,
        elevation: 2,
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    cardTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
    schoolName: { fontSize: 13, color: '#64748b', marginTop: 4, fontWeight: '500' },
    cardSubtitle: { fontSize: 13, color: '#4f46e5', fontWeight: '700' },
    emptyText: { textAlign: 'center', marginTop: 40, color: '#64748b', fontSize: 15, fontWeight: '500' },
});
