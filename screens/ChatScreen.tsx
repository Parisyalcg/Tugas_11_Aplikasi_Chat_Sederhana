import React, { useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  Button,
  FlatList,
  Image,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import {
  auth,
  db,
  storage,
  signOut,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  ref,
  uploadBytes,
  getDownloadURL,
} from "../firebase";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../App";

type Message = {
  id: string;
  text?: string;
  imageUrl?: string;
  username: string;
  createdAt: any;
  uid: string;
};

type Props = NativeStackScreenProps<RootStackParamList, "Chat">;

export default function ChatScreen({ navigation, route }: Props) {
  const { username } = route.params;
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const flatListRef = useRef<FlatList>(null);

  // tombol logout di header
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Button
          title="Logout"
          onPress={async () => {
            await signOut(auth);
          }}
        />
      ),
    });
  }, [navigation]);

  // load history dari AsyncStorage + realtime dari Firestore
  useEffect(() => {
    let unsub: (() => void) | undefined;

    const loadMessages = async () => {
      const cached = await AsyncStorage.getItem("chat_messages");
      if (cached) {
        setMessages(JSON.parse(cached));
      }

      const q = query(
        collection(db, "messages"),
        orderBy("createdAt", "asc")
      );

      unsub = onSnapshot(q, async (snap) => {
        const list: Message[] = [];
        snap.forEach((doc) => {
          const data = doc.data() as any;
          list.push({
            id: doc.id,
            text: data.text,
            imageUrl: data.imageUrl,
            username: data.username,
            createdAt: data.createdAt,
            uid: data.uid,
          });
        });
        setMessages(list);
        await AsyncStorage.setItem("chat_messages", JSON.stringify(list));
        
        // Auto scroll ke bawah setelah ada pesan baru
        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 100);
      });
    };

    loadMessages();

    return () => {
      if (unsub) unsub();
    };
  }, []);

  const sendMessage = async (imageUrl?: string) => {
    if (!text && !imageUrl) return;
    const user = auth.currentUser;
    if (!user) return;

    setSending(true);
    try {
      await addDoc(collection(db, "messages"), {
        text: text || null,
        imageUrl: imageUrl || null,
        username: username,
        uid: user.uid,
        createdAt: serverTimestamp(),
      });
      setText("");
    } catch (error: any) {
      alert("Gagal mengirim pesan: " + error.message);
    } finally {
      setSending(false);
    }
  };

  const handlePickImage = async () => {
    const { status } =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      alert("Izin akses galeri diperlukan untuk upload gambar.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return;
    }

    const asset = result.assets[0];
    const uri = asset.uri;
    if (!uri) return;

    try {
      setSending(true);
      const response = await fetch(uri);
      const blob = await response.blob();

      const user = auth.currentUser;
      if (!user) return;

      const imageRef = ref(
        storage,
        `images/${user.uid}-${Date.now()}.jpg`
      );
      await uploadBytes(imageRef, blob);
      const downloadUrl = await getDownloadURL(imageRef);

      await sendMessage(downloadUrl);
      alert("Gambar berhasil diupload!");
    } catch (e: any) {
      console.log(e);
      alert("Gagal upload gambar: " + e.message);
    } finally {
      setSending(false);
    }
  };

  const renderItem = ({ item }: { item: Message }) => {
    const isCurrentUser = item.uid === auth.currentUser?.uid;
    
    return (
      <View
        style={[
          styles.message,
          isCurrentUser ? styles.myMessage : styles.otherMessage,
        ]}
      >
        {!isCurrentUser && (
          <Text style={styles.username}>{item.username}</Text>
        )}
        {item.text ? <Text style={styles.text}>{item.text}</Text> : null}
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.image} />
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={() =>
          flatListRef.current?.scrollToEnd({ animated: true })
        }
        onLayout={() => flatListRef.current?.scrollToEnd({ animated: false })}
      />

      {sending && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color="#2196F3" />
          <Text style={styles.loadingText}>Mengirim...</Text>
        </View>
      )}

      <View style={styles.inputRow}>
        <TouchableOpacity 
          onPress={handlePickImage} 
          style={styles.imageButton}
          disabled={sending}
        >
          <Text style={styles.cameraIcon}>📷</Text>
        </TouchableOpacity>

        <TextInput
          style={styles.input}
          placeholder="Tulis pesan..."
          value={text}
          onChangeText={setText}
          multiline
          maxLength={500}
          editable={!sending}
        />

        <TouchableOpacity
          onPress={() => sendMessage()}
          disabled={!text.trim() || sending}
          style={[
            styles.sendButton,
            (!text.trim() || sending) && styles.sendButtonDisabled,
          ]}
        >
          <Text style={styles.sendButtonText}>
            {sending ? "..." : "Kirim"}
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  messagesList: {
    padding: 12,
    paddingBottom: 20,
  },
  message: {
    marginBottom: 8,
    padding: 12,
    borderRadius: 16,
    maxWidth: "80%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  myMessage: {
    alignSelf: "flex-end",
    backgroundColor: "#2196F3",
  },
  otherMessage: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
  },
  username: {
    fontWeight: "bold",
    marginBottom: 4,
    fontSize: 12,
    color: "#666",
  },
  text: {
    fontSize: 15,
    color: "#333",
    lineHeight: 20,
  },
  image: {
    marginTop: 8,
    width: 200,
    height: 200,
    borderRadius: 12,
  },
  loadingContainer: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#e0e0e0",
  },
  loadingText: {
    marginLeft: 10,
    color: "#666",
  },
  inputRow: {
    flexDirection: "row",
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: "#e0e0e0",
    alignItems: "center",
    backgroundColor: "#fff",
    gap: 8,
  },
  imageButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  cameraIcon: {
    fontSize: 24,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e0e0e0",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#f8f8f8",
    fontSize: 15,
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: "#2196F3",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  sendButtonDisabled: {
    backgroundColor: "#ccc",
  },
  sendButtonText: {
    color: "#fff",
    fontWeight: "bold",
    fontSize: 14,
  },
});