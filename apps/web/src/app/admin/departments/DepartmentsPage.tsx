import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { departmentsApi, getApiErrorMessage } from 'api';
import type { Department } from 'types';
import { Badge, Button, Card, Input, Modal } from 'shared/components';

type Feedback = { type: 'success' | 'error'; message: string } | null;

export function DepartmentsPage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [editing, setEditing] = useState<Department | 'new' | null>(null);

  const reload = useCallback(
    () =>
      departmentsApi
        .list()
        .then(setDepartments)
        .catch((err) =>
          setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to load departments') }),
        ),
    [],
  );

  useEffect(() => {
    departmentsApi
      .list()
      .then(setDepartments)
      .catch((err) =>
        setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to load departments') }),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Departments</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Group doctors by specialty area. Departments can be renamed or deactivated; deactivated
            departments cannot be assigned to new doctors.
          </p>
        </div>
        <Button leftIcon={<Plus size={16} />} onClick={() => setEditing('new')}>
          Add department
        </Button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[7px] border px-4 py-3 text-[13px] ${
            feedback.type === 'success'
              ? 'border-success/20 bg-success-bg text-success'
              : 'border-danger/20 bg-danger-bg text-danger'
          }`}
        >
          {feedback.message}
        </div>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <p className="px-6 py-12 text-center text-[13px] text-ink-muted">Loading departments...</p>
        ) : departments.length === 0 ? (
          <p className="px-6 py-12 text-center text-[13px] text-ink-muted">
            No departments yet. Add one to start grouping doctors.
          </p>
        ) : (
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Description</th>
                <th className="px-5 py-3 text-right">Doctors</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {departments.map((d) => (
                <tr key={d.id} className="hover:bg-bg/60">
                  <td className="px-5 py-3 font-medium text-ink">{d.name}</td>
                  <td className="px-5 py-3 text-ink-secondary">{d.description ?? '—'}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-ink-secondary">
                    {d.doctorsCount}
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={d.isActive ? 'success' : 'neutral'}>
                      {d.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Pencil size={14} />}
                      onClick={() => setEditing(d)}
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {editing && (
        <DepartmentModal
          department={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setFeedback({ type: 'success', message });
            void reload();
          }}
        />
      )}
    </div>
  );
}

function DepartmentModal({
  department,
  onClose,
  onSaved,
}: {
  department: Department | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState(department?.name ?? '');
  const [description, setDescription] = useState(department?.description ?? '');
  const [isActive, setIsActive] = useState(department?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (department) {
        await departmentsApi.update(department.id, {
          name: name.trim(),
          description: description.trim() || null,
          isActive,
        });
        onSaved(`Saved changes to ${name.trim()}.`);
      } else {
        await departmentsApi.create({
          name: name.trim(),
          description: description.trim() || undefined,
          isActive,
        });
        onSaved(`Added ${name.trim()}.`);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save department'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={department ? 'Edit department' : 'Add department'}
      description="Names must be unique within the clinic."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          minLength={2}
          maxLength={120}
          required
        />
        <Input
          label="Description"
          helperText="Optional, shown to staff only"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={255}
        />
        <label className="flex items-center gap-2.5 text-[13px] font-medium text-ink">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-border-strong accent-primary"
          />
          Active (can be assigned to doctors)
        </label>

        {error && <p className="text-[13px] text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {department ? 'Save changes' : 'Add department'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
