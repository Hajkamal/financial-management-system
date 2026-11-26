import React, { useState, useMemo } from "react";
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  KeyRound,
  Trash2,
  Edit3,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Crown,
  Calculator,
  Eye,
  EyeOff,
  Briefcase,
  Sliders,
  LogIn,
  Lock,
  Mail,
  Phone,
  Sparkles,
  HelpCircle,
  FileSpreadsheet,
  Clock,
  UserCheck,
} from "lucide-react";
import { AppUser, UserRole, UserPermissions } from "../types";
import {
  PERMISSION_DEFINITIONS,
  getPermissionsByRole,
  ALL_PERMISSIONS_GRANTED,
} from "../utils/permissions";
import {
  toPersianDigits,
  toEnglishDigits,
  normalizeEmail,
  normalizePassword,
} from "../utils/formatters";
import { ConfirmDeleteModal } from "./ConfirmDeleteModal";
import { SyncHistoryViewer } from "./SyncHistoryViewer";
import { SyncAuditLog } from "../types";

interface UsersViewProps {
  users: AppUser[];
  currentUser: AppUser;
  syncLogs?: SyncAuditLog[];
  isLoadingSyncLogs?: boolean;
  onRefreshSyncLogs?: () => void;
  onClearSyncLogs?: () => void;
  onTriggerPush?: () => Promise<{ success: boolean; message: string }>;
  onTriggerPull?: () => Promise<boolean>;
  isCloudConnected?: boolean;
  onAddUser: (user: Omit<AppUser, "id" | "createdAt">) => Promise<boolean>;
  onUpdateUser: (id: string, updates: Partial<AppUser>) => Promise<boolean>;
  onDeleteUser: (id: string) => Promise<boolean>;
  onSwitchUser: (user: AppUser) => void;
  onShowToast: (msg: string) => void;
  initialSubTab?: "users" | "sync-history";
}

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  currentUser,
  syncLogs = [],
  isLoadingSyncLogs = false,
  onRefreshSyncLogs = () => {},
  onClearSyncLogs,
  onTriggerPush,
  onTriggerPull,
  isCloudConnected = true,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onSwitchUser,
  onShowToast,
  initialSubTab = "users",
}) => {
  const [activeSubTab, setActiveSubTab] = useState<"users" | "sync-history">(
    initialSubTab,
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | UserRole>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "pending" | "inactive"
  >("all");

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<AppUser | null>(null);
  const [passwordModalUser, setPasswordModalUser] = useState<AppUser | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [visiblePasswordUserId, setVisiblePasswordUserId] = useState<
    string | null
  >(null);

  // Filtered users
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (!searchTerm.trim()) return true;

      const term = searchTerm.toLowerCase().trim();
      return (
        (u.fullName || "").toLowerCase().includes(term) ||
        (u.email || "").toLowerCase().includes(term) ||
        (u.roleTitle || "").toLowerCase().includes(term) ||
        (u.phone && u.phone.includes(term))
      );
    });
  }, [users, roleFilter, statusFilter, searchTerm]);

  // Statistics
  const stats = useMemo(() => {
    return {
      total: users.length,
      active: users.filter((u) => u.status === "active").length,
      pending: users.filter((u) => u.status === "pending").length,
      admins: users.filter((u) => u.role === "super_admin").length,
      accountants: users.filter(
        (u) => u.role === "accountant" || u.role === "finance_manager",
      ).length,
      viewers: users.filter((u) => u.role === "viewer").length,
    };
  }, [users]);

  const handleOpenAddModal = () => {
    setEditingUser(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (user: AppUser) => {
    setEditingUser(user);
    setIsModalOpen(true);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    const clean = normalizePassword(newPassword);
    if (!clean || clean.length < 12) {
      onShowToast("کلمه عبور باید حداقل ۱۲ کاراکتر باشد.");
      return;
    }

    const saved = await onUpdateUser(passwordModalUser.id, { password: clean });
    if (!saved) return;
    setPasswordModalUser(null);
    setNewPassword("");
    setShowResetPassword(false);
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case "super_admin":
        return {
          label: "مدیر کل سامانه",
          bg: "bg-amber-100 text-amber-800 border-amber-300",
          icon: Crown,
          iconColor: "text-amber-600",
        };
      case "finance_manager":
        return {
          label: "مدیر مالی",
          bg: "bg-blue-100 text-blue-800 border-blue-300",
          icon: Briefcase,
          iconColor: "text-blue-600",
        };
      case "accountant":
        return {
          label: "کارشناس حسابداری",
          bg: "bg-emerald-100 text-emerald-800 border-emerald-300",
          icon: Calculator,
          iconColor: "text-emerald-600",
        };
      case "viewer":
        return {
          label: "ناظر (فقط خواندنی)",
          bg: "bg-slate-100 text-slate-700 border-slate-300",
          icon: Eye,
          iconColor: "text-slate-600",
        };
      case "custom":
      default:
        return {
          label: "دسترسی سفارشی",
          bg: "bg-purple-100 text-purple-800 border-purple-300",
          icon: Sliders,
          iconColor: "text-purple-600",
        };
    }
  };

  return (
    <div className="space-y-6" id="users-view-container">
      {/* Sub-Tab Navigation */}
      <div className="flex items-center gap-2 p-1.5 bg-slate-200/80 rounded-2xl w-fit">
        <button
          type="button"
          onClick={() => setActiveSubTab("users")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeSubTab === "users"
              ? "bg-white text-blue-700 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>مدیریت کاربران و دسترسی‌ها</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700 font-mono">
            {toPersianDigits(users.length)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab("sync-history");
            onRefreshSyncLogs();
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeSubTab === "sync-history"
              ? "bg-white text-blue-700 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>تاریخچه تغییرات و وضعیت همگام‌سازی سرور</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-blue-50 text-blue-700 font-mono">
            {toPersianDigits(syncLogs.length)}
          </span>
        </button>
      </div>

      {activeSubTab === "sync-history" ? (
        <SyncHistoryViewer
          syncLogs={syncLogs}
          isLoading={isLoadingSyncLogs}
          currentUser={currentUser}
          onRefreshLogs={onRefreshSyncLogs}
          onClearLogs={onClearSyncLogs}
          onTriggerPush={onTriggerPush}
          onTriggerPull={onTriggerPull}
          onShowToast={onShowToast}
          isCloudConnected={isCloudConnected}
        />
      ) : (
        <>
          {/* Top Banner with Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-500 block mb-1">
                  کل کاربران ثبت‌شده
                </span>
                <span className="text-2xl font-black text-slate-900">
                  {toPersianDigits(stats.total)}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  حساب‌های کاربری در سامانه
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-500 block mb-1">
                  کاربران فعال
                </span>
                <span className="text-2xl font-black text-emerald-600">
                  {toPersianDigits(stats.active)}
                </span>
                <span className="text-[11px] text-emerald-700/80 block mt-0.5">
                  دارای مجوز ورود به سامانه
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border shadow-xs flex items-center justify-between transition-all ${
                stats.pending > 0
                  ? "bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/30"
                  : "bg-white border-slate-200"
              }`}
            >
              <div>
                <span className="text-xs text-amber-800 font-bold block mb-1">
                  در انتظار تایید ادمین
                </span>
                <span className="text-2xl font-black text-amber-700">
                  {toPersianDigits(stats.pending)}
                </span>
                <span className="text-[11px] text-amber-600/80 block mt-0.5">
                  کاربران ثبت‌نامی معلق
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center border border-amber-200">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-500 block mb-1">
                  مدیران ارشد سامانه
                </span>
                <span className="text-2xl font-black text-amber-600">
                  {toPersianDigits(stats.admins)}
                </span>
                <span className="text-[11px] text-amber-700/80 block mt-0.5">
                  دسترسی تام و نامحدود
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
                <Crown className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-500 block mb-1">
                  ثبت‌کنندگان اسناد مالی
                </span>
                <span className="text-2xl font-black text-indigo-600">
                  {toPersianDigits(stats.accountants)}
                </span>
                <span className="text-[11px] text-indigo-700/80 block mt-0.5">
                  حسابداران و مدیران مالی
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
                <Calculator className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Action Header & Filters */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-blue-600" />
                  <span>فهرست کاربران و کنترل سطوح دسترسی (RBAC)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تعریف کاربران جدید، تعیین دسترسی فقط خواندنی یا ثبت درآمد و
                  هزینه، و رهگیری اسناد
                </p>
              </div>

              <button
                id="add-user-btn"
                onClick={handleOpenAddModal}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>+ تعریف کاربر جدید</span>
              </button>
            </div>

            {/* Filter Toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              {/* Search Box */}
              <div className="relative">
                <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="جستجوی نام، ایمیل، سِمَت یا شماره تلفن..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pr-9 pl-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-none text-slate-800"
                />
              </div>

              {/* Role Filter */}
              <div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-none text-slate-700 bg-slate-50/50 cursor-pointer"
                >
                  <option value="all">تمام نقش‌ها</option>
                  <option value="super_admin">
                    مدیر کل سامانه (Super Admin)
                  </option>
                  <option value="finance_manager">
                    مدیر مالی (Finance Manager)
                  </option>
                  <option value="accountant">
                    کارشناس حسابداری (Accountant)
                  </option>
                  <option value="viewer">ناظر / فقط خواندنی (Viewer)</option>
                  <option value="custom">دسترسی سفارشی (Custom)</option>
                </select>
              </div>

              {/* Status Filter */}
              <div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-none text-slate-700 bg-slate-50/50 cursor-pointer"
                >
                  <option value="all">تمام وضعیت‌ها</option>
                  <option value="active">فقط کاربران فعال</option>
                  <option value="pending">در انتظار تایید مدیر ارشد</option>
                  <option value="inactive">کاربران غیرفعال و معلق</option>
                </select>
              </div>
            </div>
          </div>

          {/* Users Cards / List */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredUsers.map((user) => {
              const roleBadge = getRoleBadge(user.role);
              const RoleIcon = roleBadge.icon;
              const isCurrentUser =
                currentUser.id === user.id || currentUser.email === user.email;
              const isSuperAdminEmail =
                user.email.toLowerCase() === "vahidkamali03@gmail.com";

              // Count active permissions
              const grantedCount = Object.values(user.permissions).filter(
                Boolean,
              ).length;
              const totalPermCount = Object.keys(user.permissions).length;

              return (
                <div
                  key={user.id}
                  className={`bg-white rounded-2xl border transition-all shadow-xs flex flex-col justify-between overflow-hidden ${
                    isCurrentUser
                      ? "border-blue-500 ring-2 ring-blue-500/20"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="p-5 space-y-4">
                    {/* Card Header: Avatar & Names & Role */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center font-black text-lg shadow-sm border border-white/20 shrink-0">
                          {user.firstName
                            ? user.firstName[0]
                            : user.fullName[0]}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-slate-900 text-sm">
                              {user.fullName}
                            </span>
                            {isCurrentUser && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                                شما (کاربر جاری)
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-slate-500 block mt-0.5">
                            {user.roleTitle}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg border shrink-0 ${roleBadge.bg}`}
                      >
                        <RoleIcon
                          className={`w-3.5 h-3.5 ${roleBadge.iconColor}`}
                        />
                        <span>{roleBadge.label}</span>
                      </span>
                    </div>

                    {/* Contact Info & Details */}
                    <div className="space-y-1.5 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5" />
                          <span>ایمیل کاربری:</span>
                        </span>
                        <span
                          className="font-mono font-medium text-slate-800 text-[11px] select-all"
                          dir="ltr"
                        >
                          {user.email}
                        </span>
                      </div>

                      {user.phone && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5" />
                            <span>شماره تماس:</span>
                          </span>
                          <span className="font-mono text-slate-700">
                            {user.phone}
                          </span>
                        </div>
                      )}

                      {/* Password row with view toggle */}
                      <div className="flex items-center justify-between text-slate-600 pt-1 border-t border-slate-200/60">
                        <span className="text-slate-400 flex items-center gap-1">
                          <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                          <span>امنیت کلمه عبور:</span>
                        </span>
                        <div
                          className="flex items-center gap-1.5 font-mono text-[11px]"
                          dir="ltr"
                        >
                          <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-[10px]">
                            {visiblePasswordUserId === user.id
                              ? "SHA-256 Encrypted"
                              : "••••••••"}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setVisiblePasswordUserId((prev) =>
                                prev === user.id ? null : user.id,
                              )
                            }
                            className="text-slate-400 hover:text-slate-700 p-0.5 rounded transition-colors cursor-pointer"
                            title={
                              visiblePasswordUserId === user.id
                                ? "مخفی‌سازی"
                                : "بررسی وضعیت رمز عبور"
                            }
                          >
                            {visiblePasswordUserId === user.id ? (
                              <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-slate-600 pt-1 border-t border-slate-200/60">
                        <span className="text-slate-400">وضعیت حساب:</span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold text-[11px] ${
                            user.status === "active"
                              ? "text-emerald-700"
                              : user.status === "pending"
                                ? "text-amber-700"
                                : "text-slate-500"
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              user.status === "active"
                                ? "bg-emerald-500"
                                : user.status === "pending"
                                  ? "bg-amber-500 animate-pulse"
                                  : "bg-slate-400"
                            }`}
                          ></span>
                          <span>
                            {user.status === "active"
                              ? "فعال و مجاز به ورود"
                              : user.status === "pending"
                                ? "در انتظار تایید مدیر ارشد"
                                : "غیرفعال / معلق"}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Permissions Snapshot Tags */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-2">
                        <span className="text-slate-500 font-medium">
                          مجوزهای فعال:
                        </span>
                        <span className="font-bold text-slate-700">
                          {toPersianDigits(grantedCount)} از{" "}
                          {toPersianDigits(totalPermCount)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {user.permissions.canCreateTransactions ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-medium">
                            ✓ ثبت درآمد و هزینه
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-400 text-[10px]">
                            ✕ عدم امکان ثبت
                          </span>
                        )}

                        {user.permissions.canEditTransactions ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-medium">
                            ✓ ویرایش اسناد
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-400 text-[10px]">
                            فقط خواندنی
                          </span>
                        )}

                        {user.permissions.canExportExcel && (
                          <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-medium flex items-center gap-1">
                            <FileSpreadsheet className="w-2.5 h-2.5" />
                            <span>خروجی اکسل</span>
                          </span>
                        )}

                        {user.permissions.canManageSalaryMatrix && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-medium">
                            ✓ ماتریس حقوق
                          </span>
                        )}

                        {user.permissions.canManageUsers && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-medium">
                            ★ مدیریت کاربران
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-1 text-xs">
                    {/* Switch or Approve button */}
                    {user.status === "pending" ? (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateUser(user.id, {
                            status: "active",
                            roleTitle:
                              user.roleTitle
                                .replace("(در انتظار تایید)", "")
                                .trim() || "کاربر فعال",
                          });
                          onShowToast(
                            `حساب کاربری ${user.fullName} با موفقیت تایید و فعال شد.`,
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer shadow-xs"
                        title="تایید و فعال‌سازی حساب کاربر"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>تایید حساب کاربر</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchUser(user);
                          onShowToast(
                            `با موفقیت به کاربر ${user.fullName} سوئیچ شدید.`,
                          );
                        }}
                        className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer ${
                          isCurrentUser
                            ? "bg-blue-600 text-white"
                            : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                        title="ورود و تست سامانه با دسترسی‌های این کاربر"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>
                          {isCurrentUser ? "کاربر فعال" : "ورود با این حساب"}
                        </span>
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      {/* Reset Password */}
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordModalUser(user);
                          setNewPassword("");
                        }}
                        className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                        title="تغییر رمز عبور"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>

                      {/* Edit User */}
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(user)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="ویرایش مشخصات و دسترسی‌ها"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {/* Delete User (Protected for super admin) */}
                      {!isSuperAdminEmail ? (
                        <button
                          type="button"
                          onClick={() => setDeletingUser(user)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="حذف حساب کاربر"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <span
                          className="p-1.5 text-amber-500"
                          title="حساب مدیر کل سامانه غیرقابل حذف است"
                        >
                          <Crown className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Add / Edit User Modal */}

      {isModalOpen && (
        <UserModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingUser(null);
          }}
          userToEdit={editingUser}
          onSave={async (userData) => {
            const saved = editingUser
              ? await onUpdateUser(editingUser.id, userData)
              : await onAddUser(userData);
            if (saved) {
              setIsModalOpen(false);
              setEditingUser(null);
            }
          }}
        />
      )}

      {/* Change Password Modal */}
      {passwordModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-200"
            dir="rtl"
          >
            <div className="flex items-center gap-2 text-amber-600 font-bold mb-2">
              <KeyRound className="w-5 h-5" />
              <span>تغییر کلمه عبور کاربر</span>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              کاربر:{" "}
              <strong className="text-slate-800">
                {passwordModalUser.fullName}
              </strong>{" "}
              ({passwordModalUser.email})
            </p>

            {/* Current Password Security Notice */}
            <div className="mb-4 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
              <span className="text-slate-500">وضعیت امنیت رمز:</span>
              <span
                className="font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-[11px]"
                dir="ltr"
              >
                {"رمز سرور قابل مشاهده نیست"}
              </span>
            </div>

            <form onSubmit={handleSavePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  کلمه عبور جدید *
                </label>
                <div className="relative">
                  <input
                    type={showResetPassword ? "text" : "password"}
                    dir="ltr"
                    required
                    placeholder="حداقل ۱۲ کاراکتر"
                    value={newPassword}
                    onChange={(e) =>
                      setNewPassword(toEnglishDigits(e.target.value))
                    }
                    className="w-full pl-10 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none font-mono text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword(!showResetPassword)}
                    className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    title={showResetPassword ? "مخفی کردن" : "نمایش رمز"}
                  >
                    {showResetPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  اعداد فارسی یا عربی خودکار به ارقام انگلیسی تبدیل می‌شوند.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordModalUser(null);
                    setNewPassword("");
                    setShowResetPassword(false);
                  }}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-xl font-medium cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold transition-colors cursor-pointer"
                >
                  ذخیره رمز عبور
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={!!deletingUser}
        title="حذف حساب کاربر"
        itemName={
          deletingUser ? `${deletingUser.fullName} (${deletingUser.email})` : ""
        }
        warningText="آیا از حذف این کاربر اطمینان دارید؟ با حذف کاربر، دسترسی وی به سامانه قطع می‌شود ولی اسناد مالی قبلی ثبت‌شده با نام او در سیستم باقی خواهد ماند."
        onConfirm={() => {
          if (deletingUser) {
            onDeleteUser(deletingUser.id);
            onShowToast(`کاربر ${deletingUser.fullName} از سامانه حذف شد.`);
            setDeletingUser(null);
          }
        }}
        onCancel={() => setDeletingUser(null)}
      />
    </div>
  );
};

// ==========================================
// Sub-component: Add / Edit User Modal
// ==========================================

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  userToEdit: AppUser | null;
  onSave: (data: Omit<AppUser, "id" | "createdAt">) => void;
}

const UserModal: React.FC<UserModalProps> = ({
  isOpen,
  onClose,
  userToEdit,
  onSave,
}) => {
  const fallbackNames = useMemo(() => {
    const rawFull = (userToEdit?.fullName || "").trim();
    const parts = rawFull ? rawFull.split(/\s+/) : [];
    const first = (userToEdit?.firstName || "").trim() || parts[0] || "";
    const last =
      (userToEdit?.lastName || "").trim() ||
      (parts.length > 1 ? parts.slice(1).join(" ") : first);
    return { first, last };
  }, [userToEdit]);

  const [firstName, setFirstName] = useState(fallbackNames.first);
  const [lastName, setLastName] = useState(fallbackNames.last);
  const [email, setEmail] = useState(userToEdit?.email || "");
  const [password, setPassword] = useState("");
  const [showModalPassword, setShowModalPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [roleTitle, setRoleTitle] = useState(
    userToEdit?.roleTitle || "کارشناس حسابداری",
  );
  const [role, setRole] = useState<UserRole>(userToEdit?.role || "accountant");
  const [status, setStatus] = useState<"active" | "pending" | "inactive">(
    userToEdit?.status || "active",
  );
  const [phone, setPhone] = useState(userToEdit?.phone || "");
  const [notes, setNotes] = useState(userToEdit?.notes || "");

  // Permissions state
  const [permissions, setPermissions] = useState<UserPermissions>(
    userToEdit
      ? { ...userToEdit.permissions }
      : getPermissionsByRole("accountant"),
  );

  const isSuperAdminEmail =
    userToEdit?.email.toLowerCase() === "vahidkamali03@gmail.com";

  // Handle preset role change
  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    if (newRole !== "custom") {
      const preset = getPermissionsByRole(newRole);
      setPermissions(preset);

      // Suggest suitable title
      if (newRole === "super_admin") setRoleTitle("مدیر ارشد سامانه");
      else if (newRole === "finance_manager") setRoleTitle("مدیر مالی");
      else if (newRole === "accountant")
        setRoleTitle("کارشناس حسابداری و ثبت اسناد");
      else if (newRole === "viewer")
        setRoleTitle("ناظر و حسابرس (فقط خواندنی)");
    }
  };

  // Toggle individual permission
  const handleTogglePermission = (key: keyof UserPermissions) => {
    if (isSuperAdminEmail && key === "canManageUsers") return; // Cannot revoke manage users from root super admin
    setPermissions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // If user toggles individual permissions, mark role as custom if it doesn't match presets
      setRole("custom");
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = userToEdit
      ? normalizeEmail(userToEdit.email)
      : normalizeEmail(email);
    const cleanPassword = userToEdit ? "" : normalizePassword(password);
    const cleanPhone = toEnglishDigits(phone).trim() || undefined;

    if (!cleanFirst || !cleanLast) {
      setFormError("لطفاً نام و نام خانوادگی را وارد نمایید.");
      return;
    }
    if (!cleanEmail) {
      setFormError("لطفاً نشانی ایمیل را وارد نمایید.");
      return;
    }
    if (!userToEdit && (!cleanPassword || cleanPassword.length < 12)) {
      setFormError(
        "لطفاً برای کاربر جدید یک کلمه عبور با حداقل ۱۲ کاراکتر (شامل حروف بزرگ، کوچک و عدد) وارد نمایید.",
      );
      return;
    }

    const fullName = `${cleanFirst} ${cleanLast}`.trim();

    onSave({
      firstName: cleanFirst,
      lastName: cleanLast,
      fullName,
      email: cleanEmail,
      ...(!userToEdit && cleanPassword ? { password: cleanPassword } : {}),
      role,
      roleTitle: roleTitle.trim() || "کاربر سامانه",
      status,
      permissions,
      phone: cleanPhone,
      notes: notes.trim() || undefined,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div>
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <span>
                {userToEdit
                  ? "ویرایش مشخصات و دسترسی‌های کاربر"
                  : "تعریف کاربر جدید برای ورود به سامانه"}
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              تعیین اطلاعات کاربری، نقش و تعیین دسترسی خواندن/نوشتن و ثبت اسناد
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-200/60 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Modal Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs"
        >
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs">
              {formError}
            </div>
          )}

          {/* First & Last Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 font-semibold mb-1.5">
                نام *
              </label>
              <input
                type="text"
                required
                placeholder="مثلاً: وحید"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-800 font-medium"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1.5">
                نام خانوادگی *
              </label>
              <input
                type="text"
                required
                placeholder="مثلاً: کمالی"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-800 font-medium"
              />
            </div>
          </div>

          {/* Email & Password */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 font-semibold mb-1.5">
                نشانی ایمیل ورود *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  disabled={Boolean(userToEdit)}
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(toEnglishDigits(e.target.value))}
                  className="w-full pr-10 pl-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-800 font-mono text-left disabled:bg-slate-100"
                />
              </div>
            </div>

            {!userToEdit ? (
              <div>
                <label className="block text-slate-700 font-semibold mb-1.5">
                  کلمه عبور ورود به سامانه *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
                  <input
                    type={showModalPassword ? "text" : "password"}
                    required
                    dir="ltr"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(toEnglishDigits(e.target.value))}
                    className="w-full pr-10 pl-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-800 font-mono text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowModalPassword(!showModalPassword)}
                    className="absolute left-3 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                    title={showModalPassword ? "مخفی کردن" : "نمایش کلمه عبور"}
                  >
                    {showModalPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  حداقل ۱۲ کاراکتر (حروف بزرگ، کوچک و عدد). اعداد فارسی خودکار به انگلیسی تبدیل می‌شوند.
                </span>
              </div>
            ) : (
              <div>
                <label className="block text-slate-700 font-semibold mb-1.5">
                  کلمه عبور ورود به سامانه
                </label>
                <div className="px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-slate-600 text-[11px] leading-relaxed">
                  تغییر رمز عبور به دلایل امنیتی از ویرایش دسترسی‌ها جداست. برای تغییر رمز از دکمه کلید (تغییر رمز) روی کارت کاربر استفاده کنید.
                </div>
              </div>
            )}
          </div>

          {/* Job Title & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 font-semibold mb-1.5">
                عنوان سِمَت یا مسئولیت
              </label>
              <input
                type="text"
                placeholder="مثلاً: مدیر ارشد مالی / حسابدار فروش باسینا"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1.5">
                شماره همراه (اختیاری)
              </label>
              <input
                type="text"
                dir="ltr"
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                value={phone}
                onChange={(e) => setPhone(toEnglishDigits(e.target.value))}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-800 font-mono text-left"
              />
            </div>
          </div>

          {/* Role Preset Selector */}
          <div>
            <label className="block text-slate-700 font-semibold mb-2">
              انتخاب الگوی نقش کاربری (Preset Role)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handleRoleChange("super_admin")}
                className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                  role === "super_admin"
                    ? "border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-400/30"
                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <Crown className="w-4 h-4 text-amber-600" />
                  <span>مدیر کل سامانه</span>
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  دسترسی نامحدود و مدیریت کاربران
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleRoleChange("finance_manager")}
                className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                  role === "finance_manager"
                    ? "border-blue-500 bg-blue-50 text-blue-900 ring-2 ring-blue-400/30"
                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <Briefcase className="w-4 h-4 text-blue-600" />
                  <span>مدیر مالی</span>
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  کلیه تراکنش‌ها و ماتریس حقوق
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleRoleChange("accountant")}
                className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                  role === "accountant"
                    ? "border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-400/30"
                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <Calculator className="w-4 h-4 text-emerald-600" />
                  <span>حسابدار (ثبت و ویرایش)</span>
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  ثبت درآمد و هزینه + اکسل
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleRoleChange("viewer")}
                className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                  role === "viewer"
                    ? "border-slate-700 bg-slate-100 text-slate-900 ring-2 ring-slate-400/30"
                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <Eye className="w-4 h-4 text-slate-600" />
                  <span>ناظر / فقط خواندنی</span>
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  مشاهده گزارش‌ها و دریافت اکسل
                </p>
              </button>
            </div>
          </div>

          {/* Granular Permissions Matrix */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <label className="text-slate-800 font-bold block">
                ماتریس دسترسی‌های تفکیک‌شده (Permissions)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPermissions({ ...ALL_PERMISSIONS_GRANTED });
                    setRole("super_admin");
                  }}
                  className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                >
                  انتخاب همه
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setPermissions(getPermissionsByRole("viewer"));
                    setRole("viewer");
                  }}
                  className="text-[11px] text-slate-500 hover:underline cursor-pointer"
                >
                  فقط خواندنی
                </button>
              </div>
            </div>

            {/* Financial Group */}
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2.5">
              <span className="font-bold text-slate-700 text-xs flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-emerald-600" />
                <span>عملیات مالی و اسناد (دفتر کل)</span>
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {PERMISSION_DEFINITIONS.filter(
                  (p) => p.category === "financial",
                ).map((p) => (
                  <label
                    key={p.key}
                    className="flex items-start gap-2.5 p-2 rounded-xl bg-white border border-slate-200/60 hover:border-slate-300 cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={permissions[p.key]}
                      onChange={() => handleTogglePermission(p.key)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 block">
                        {p.title}
                      </span>
                      <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">
                        {p.description}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* HR Group */}
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2.5">
              <span className="font-bold text-slate-700 text-xs flex items-center gap-1.5">
                <Briefcase className="w-4 h-4 text-blue-600" />
                <span>حقوق، دستمزد، کارمندان و اعضا</span>
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {PERMISSION_DEFINITIONS.filter((p) => p.category === "hr").map(
                  (p) => (
                    <label
                      key={p.key}
                      className="flex items-start gap-2.5 p-2 rounded-xl bg-white border border-slate-200/60 hover:border-slate-300 cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={permissions[p.key]}
                        onChange={() => handleTogglePermission(p.key)}
                        className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <div>
                        <span className="font-semibold text-slate-800 block">
                          {p.title}
                        </span>
                        <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">
                          {p.description}
                        </span>
                      </div>
                    </label>
                  ),
                )}
              </div>
            </div>

            {/* System & Reports Group */}
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2.5">
              <span className="font-bold text-slate-700 text-xs flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-purple-600" />
                <span>تنظیمات سیستم، سال مالی، خروجی اکسل و کاربران</span>
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {PERMISSION_DEFINITIONS.filter(
                  (p) => p.category === "system",
                ).map((p) => (
                  <label
                    key={p.key}
                    className="flex items-start gap-2.5 p-2 rounded-xl bg-white border border-slate-200/60 hover:border-slate-300 cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={permissions[p.key]}
                      disabled={isSuperAdminEmail && p.key === "canManageUsers"}
                      onChange={() => handleTogglePermission(p.key)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 block">
                        {p.title}
                      </span>
                      <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">
                        {p.description}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* User Status Selection */}
          <div className="pt-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="font-bold text-slate-800 block text-xs">
                  وضعیت حساب کاربری
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  کاربران فقط در وضعیت «فعال» امکان ورود به سامانه را خواهند
                  داشت
                </span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStatus("active")}
                className={`py-2 px-2.5 rounded-xl font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                  status === "active"
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>فعال (مجاز به ورود)</span>
              </button>

              <button
                type="button"
                onClick={() => setStatus("pending")}
                className={`py-2 px-2.5 rounded-xl font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                  status === "pending"
                    ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>در انتظار تایید</span>
              </button>

              <button
                type="button"
                onClick={() => setStatus("inactive")}
                className={`py-2 px-2.5 rounded-xl font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                  status === "inactive"
                    ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>غیرفعال / مسدود</span>
              </button>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold transition-colors cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              id="save-user-submit-btn"
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {userToEdit ? "ذخیره تغییرات کاربر" : "ایجاد و ثبت کاربر"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
