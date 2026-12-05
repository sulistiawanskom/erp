import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { collection, doc, onSnapshot, serverTimestamp, writeBatch } from "firebase/firestore";
import { Check, CircleUserRound, KeyRound, Mail, Plus, Shield, Smartphone, Users, X } from "lucide-react";
import {
  db,
  EMPTY_PERMISSIONS,
  errorMessage,
  getFirebaseConfig,
  PERMISSION_LABELS,
  PasswordInput,
  STAFF_PERMISSIONS,
  appendAuditEventToBatch,
  createZohoMailComposeUrl,
  type StaffPermission,
  type StaffPermissions
} from "@wawancellcomp/shared";

interface Employee {
  uid: string;
  name: string;
  email: string;
  whatsapp: string;
  role: string;
  permissions: StaffPermissions;
}

interface EmployeeManagementProps {
  ownerUid: string;
}

function readPermissions(value: unknown): StaffPermissions {
  const data = typeof value === "object" && value !== null
    ? value as Record<string, unknown>
    : {};
  return STAFF_PERMISSIONS.reduce((result, permission) => {
    result[permission] = data[permission] === true;
    return result;
  }, { ...EMPTY_PERMISSIONS });
}

export function EmployeeManagement({ ownerUid }: EmployeeManagementProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [role, setRole] = useState("");
  const [permissions, setPermissions] = useState<StaffPermissions>({ ...EMPTY_PERMISSIONS });
  const [saving, setSaving] = useState(false);
  const [editingEmployeeUid, setEditingEmployeeUid] = useState<string | null>(null);
  const [editingPermissions, setEditingPermissions] = useState<StaffPermissions>({ ...EMPTY_PERMISSIONS });
  const [updatingPermissions, setUpdatingPermissions] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, "users"), (snapshot) => {
      const staff: Employee[] = [];
      snapshot.docs.forEach((employeeDoc) => {
        const data = employeeDoc.data();
        if (data.accountType !== "staff") return;
        staff.push({
          uid: employeeDoc.id,
          name: typeof data.name === "string" ? data.name : "",
          email: typeof data.email === "string" ? data.email : "",
          whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : "",
          role: typeof data.role === "string" ? data.role : "",
          permissions: readPermissions(data.permissions)
        });
      });
      setEmployees(staff.sort((a, b) => a.name.localeCompare(b.name)));
    }, (snapshotError) => setFeedback({ type: "error", text: snapshotError.message }));
  }, []);

  function togglePermission(permission: StaffPermission) {
    setPermissions((current) => ({ ...current, [permission]: !current[permission] }));
  }

  function toggleEditingPermission(permission: StaffPermission) {
    setEditingPermissions((current) => ({ ...current, [permission]: !current[permission] }));
  }

  function editEmployeePermissions(employee: Employee) {
    if (editingEmployeeUid === employee.uid) {
      setEditingEmployeeUid(null);
      return;
    }
    setEditingEmployeeUid(employee.uid);
    setEditingPermissions({ ...employee.permissions });
    setFeedback(null);
  }

  async function saveEmployeePermissions(event: FormEvent<HTMLFormElement>, employee: Employee) {
    event.preventDefault();
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Periksa file .env.local." });
      return;
    }

    setUpdatingPermissions(true);
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "users", employee.uid), {
        permissions: editingPermissions,
        updatedAt: serverTimestamp()
      });
      appendAuditEventToBatch(batch, db, {
        actorUid: ownerUid,
        action: "permissions_updated",
        entity: "user",
        entityId: employee.uid
      });
      await batch.commit();
      setEditingEmployeeUid(null);
      setFeedback({ type: "success", text: `Hak akses ${employee.name} berhasil diperbarui.` });
    } catch (updateError) {
      setFeedback({ type: "error", text: `Hak akses gagal diperbarui. Detail: ${errorMessage(updateError)}` });
    } finally {
      setUpdatingPermissions(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.endsWith("@wawancellcomp.my.id")) {
      setFeedback({ type: "error", text: "Email karyawan harus menggunakan domain @wawancellcomp.my.id." });
      return;
    }
    if (password.length < 6) {
      setFeedback({ type: "error", text: "Kata sandi awal minimal 6 karakter." });
      return;
    }
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Periksa file .env.local." });
      return;
    }

    setSaving(true);
    let secondaryApp: FirebaseApp | null = null;
    let accountCreated = false;
    let createdUid: string | null = null;
    try {
      secondaryApp = initializeApp(
        getFirebaseConfig(),
        `employee-creation-${Date.now()}-${Math.random().toString(36).slice(2)}`
      );
      const secondaryAuth = getAuth(secondaryApp);
      const credential = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, password);
      accountCreated = true;
      createdUid = credential.user.uid;
      const batch = writeBatch(db);
      batch.set(doc(db, "users", credential.user.uid), {
        uid: credential.user.uid,
        email: normalizedEmail,
        name: name.trim(),
        whatsapp: whatsapp.trim(),
        role: role.trim(),
        accountType: "staff",
        permissions,
        createdAt: serverTimestamp(),
        createdBy: ownerUid
      });
      appendAuditEventToBatch(batch, db, {
        actorUid: ownerUid,
        action: "created",
        entity: "user",
        entityId: credential.user.uid
      });
      await batch.commit();
      setName("");
      setEmail("");
      setPassword("");
      setWhatsapp("");
      setRole("");
      setPermissions({ ...EMPTY_PERMISSIONS });
      setFormOpen(false);
      setFeedback({ type: "success", text: `Akun karyawan ${normalizedEmail} berhasil dibuat.` });
    } catch (createError) {
      const detail = errorMessage(createError);
      setFeedback({
        type: "error",
        text: accountCreated
          ? `Akun Auth berhasil dibuat, tetapi profil karyawan gagal disimpan (UID: ${createdUid ?? "tidak tersedia"}). Hubungi administrator. Detail: ${detail}`
          : detail
      });
    } finally {
      try {
        if (secondaryApp) await deleteApp(secondaryApp);
      } catch (cleanupError) {
        setFeedback({
          type: "error",
          text: `Akun dibuat, tetapi sesi Firebase sekunder gagal dibersihkan. Muat ulang aplikasi. Detail: ${errorMessage(cleanupError)}`
        });
      } finally {
        setSaving(false);
      }
    }
  }

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> PENGELOLAAN AKSES</div>
          <h1>Manajemen karyawan<span className="brand-accent">.</span></h1>
          <p className="muted">Buat akun dan tentukan akses operasional untuk setiap anggota tim.</p>
        </div>
        <button className="primary-button" onClick={() => { setFormOpen((open) => !open); setFeedback(null); }}>
          {formOpen ? <X size={17} /> : <Plus size={17} />}
          {formOpen ? "Tutup formulir" : "Tambah karyawan"}
        </button>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <Shield size={17} />}
          <span>{feedback.text}</span>
          <button className="feedback-close" aria-label="Tutup pesan" onClick={() => setFeedback(null)}><X size={16} /></button>
        </div>
      )}

      {formOpen && (
        <motion.section className="form-panel glass-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
          <div className="form-panel-heading"><span className="form-heading-icon"><CircleUserRound size={19} /></span><div><h2>Akun karyawan baru</h2><p className="muted">Akun dibuat tanpa mengubah sesi owner yang sedang aktif.</p></div></div>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-field">
                <label className="field-label" htmlFor="employee-name">Nama lengkap</label>
                <input id="employee-name" className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nama karyawan" required />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="employee-email">Email kerja</label>
                <div className="input-with-icon"><Mail size={16} /><input id="employee-email" className="text-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@wawancellcomp.my.id" required /></div>
                <small className="input-hint">Gunakan domain @wawancellcomp.my.id</small>
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="employee-password">Kata sandi awal</label>
                <div className="input-with-icon"><KeyRound size={16} /><PasswordInput id="employee-password" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 6 karakter" required /></div>
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="employee-whatsapp">No. WhatsApp</label>
                <div className="input-with-icon"><Smartphone size={16} /><input id="employee-whatsapp" className="text-input" type="tel" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} placeholder="08xxxxxxxxxx" required /></div>
              </div>
              <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="employee-role">Jabatan / peran</label>
                <input id="employee-role" className="text-input" value={role} onChange={(event) => setRole(event.target.value)} placeholder="Contoh: Teknisi, Kasir, Admin" required />
              </div>
            </div>

            <fieldset className="permissions-fieldset">
              <legend>Hak akses operasional</legend>
              <p className="muted">Pilih menu dan tindakan yang boleh digunakan karyawan ini.</p>
              <div className="permissions-grid">
                {STAFF_PERMISSIONS.map((permission) => (
                  <label className={`permission-option ${permissions[permission] ? "permission-selected" : ""}`} key={permission}>
                    <input type="checkbox" checked={permissions[permission]} onChange={() => togglePermission(permission)} />
                    <span className="custom-checkbox">{permissions[permission] && <Check size={13} />}</span>
                    <span>{PERMISSION_LABELS[permission]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="form-actions">
              <span className="form-security-note"><Shield size={14} /> Akun dibuat terpisah dari sesi owner.</span>
              <button type="submit" className="primary-button" disabled={saving}>
                {saving ? <span className="button-spinner" /> : <Plus size={17} />}
                {saving ? "Membuat akun..." : "Buat akun karyawan"}
              </button>
            </div>
          </form>
        </motion.section>
      )}

      <section className="employee-section">
        <div className="section-title-row employee-list-heading">
          <div><h2>Daftar karyawan</h2><p className="muted">Data dan hak akses diperbarui secara langsung.</p></div>
          <span className="count-pill"><Users size={14} /> {employees.length} anggota</span>
        </div>
        {employees.length === 0 ? (
          <div className="empty-state glass-panel">
            <div className="empty-icon"><Users size={22} /></div>
            <h3>Belum ada karyawan</h3>
            <p className="muted">Tambahkan akun pertama untuk mulai mengatur hak akses tim.</p>
            {!formOpen && <button className="text-button" onClick={() => setFormOpen(true)}>Tambah karyawan <Plus size={16} /></button>}
          </div>
        ) : (
          <div className="employee-list">
            {employees.map((employee) => (
              <div className="employee-entry" key={employee.uid}>
                <article className="employee-row glass-panel">
                  <div className="employee-avatar">{employee.name.slice(0, 1).toUpperCase() || "K"}</div>
                  <div className="employee-identity">
                    <strong>{employee.name}</strong>
                    <a className="employee-email-link" href={createZohoMailComposeUrl(employee.email)} target="_blank" rel="noreferrer">{employee.email}</a>
                  </div>
                  <div className="employee-role">{employee.role}</div>
                  <div className="employee-access">
                    <span>{STAFF_PERMISSIONS.filter((permission) => employee.permissions[permission]).length} hak akses</span>
                    <div className="access-dots">
                      {STAFF_PERMISSIONS.map((permission) => <i key={permission} className={employee.permissions[permission] ? "access-dot-on" : ""} title={PERMISSION_LABELS[permission]} />)}
                    </div>
                    <button className="text-button employee-access-edit" type="button" onClick={() => editEmployeePermissions(employee)}>
                      {editingEmployeeUid === employee.uid ? "Tutup" : "Atur akses"}
                    </button>
                  </div>
                  <div className="employee-phone">{employee.whatsapp}</div>
                </article>
                {editingEmployeeUid === employee.uid && (
                  <motion.form
                    className="permission-editor glass-panel"
                    onSubmit={(event) => void saveEmployeePermissions(event, employee)}
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <div className="permission-editor-heading">
                      <div><h3>Hak akses · {employee.name}</h3><p className="muted">Perubahan akan langsung tersinkron ke portal karyawan.</p></div>
                      <Shield size={17} />
                    </div>
                    <div className="permissions-grid">
                      {STAFF_PERMISSIONS.map((permission) => (
                        <label className={`permission-option ${editingPermissions[permission] ? "permission-selected" : ""}`} key={permission}>
                          <input type="checkbox" checked={editingPermissions[permission]} onChange={() => toggleEditingPermission(permission)} />
                          <span className="custom-checkbox">{editingPermissions[permission] && <Check size={13} />}</span>
                          <span>{PERMISSION_LABELS[permission]}</span>
                        </label>
                      ))}
                    </div>
                    <div className="form-actions">
                      <span className="form-security-note"><Shield size={14} /> Akses diperbarui secara real-time.</span>
                      <button type="submit" className="primary-button" disabled={updatingPermissions}>
                        {updatingPermissions ? <span className="button-spinner" /> : <Check size={16} />}
                        {updatingPermissions ? "Menyimpan..." : "Simpan hak akses"}
                      </button>
                    </div>
                  </motion.form>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
}
