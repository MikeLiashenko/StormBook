// mainwindow.h — нативное окно StormBook. Экран входа + основной экран с вкладками.
// Логика в точности повторяет StormBookExe.html (пути Firebase, форматы записей).
#pragma once

#include <QMainWindow>
#include <QJsonObject>
#include <QMap>
#include <QString>

class QNetworkAccessManager;
class QStackedWidget;
class QLineEdit;
class QListWidget;
class QListWidgetItem;
class QTextBrowser;
class QLabel;
class QPushButton;
class QTimer;
class QTabWidget;
class FirebaseDb;
class FirebaseAuth;

class MainWindow : public QMainWindow {
    Q_OBJECT
public:
    explicit MainWindow(QWidget* parent = nullptr);

private slots:
    // Авторизация
    void doLogin();
    void doRegister();
    void onAuthorized(const QString& callsign, const QString& idToken, const QString& uid);
    void logout();

    // Данные
    void loadUsersCache();
    void loadRooms();
    void refreshBalance();

    // Чаты
    void openPrivateChat(const QString& username);
    void enterRoom(const QString& roomId, const QString& type, const QJsonObject& roomData);
    void createRoom(const QString& type);
    void sendChatMessage();
    void listenToChat();
    void onMessageContextMenu(const QPoint& pos);

    // Звонки
    void startCall();

    // Админ
    void adminGiveBalance();

private:
    QWidget* buildAuthScreen();
    QWidget* buildAppScreen();
    void showToast(const QString& text, bool success = false);
    QString privatePeer() const;                 // собеседник в текущем приватном чате
    bool canWriteToCurrentRoom() const;          // право писать в channel_

    // ── Сеть / Firebase ──
    QNetworkAccessManager* m_nam = nullptr;
    FirebaseDb*   m_db = nullptr;
    FirebaseAuth* m_auth = nullptr;

    // ── Состояние сессии (аналог глобалок оригинала) ──
    QString m_currentUser;            // позывной (нижний регистр)
    QString m_idToken;
    QString m_uid;
    bool    m_isSiteAdmin = false;
    QString m_currentChatTarget = "null";
    QString m_currentRoomCreator;
    QJsonObject m_currentRoomAdmins;
    QMap<QString, QJsonObject> m_usersCache;   // globalUsersCache: callsign -> данные
    int m_lastMessageCount = -1;
    QString m_lastChatTargetRendered;

    // ── Виджеты ──
    QStackedWidget* m_stack = nullptr;

    // экран входа
    QLineEdit* m_loginEmail = nullptr;
    QLineEdit* m_loginPass = nullptr;
    QLineEdit* m_regUser = nullptr;
    QLineEdit* m_regEmail = nullptr;
    QLineEdit* m_regPass = nullptr;

    // основной экран
    QLabel*      m_balanceLabel = nullptr;
    QLabel*      m_headerUser = nullptr;
    QListWidget* m_hunterList = nullptr;
    QListWidget* m_roomList = nullptr;
    QLabel*      m_chatTitle = nullptr;
    QTextBrowser* m_chatBox = nullptr;
    QLineEdit*   m_chatInput = nullptr;
    QPushButton* m_callBtn = nullptr;
    QLineEdit*   m_newRoomName = nullptr;
    QTimer*      m_pollTimer = nullptr;
    QWidget*     m_adminPanel = nullptr;
    QLineEdit*   m_adminTarget = nullptr;
    QLineEdit*   m_adminAmount = nullptr;
};
