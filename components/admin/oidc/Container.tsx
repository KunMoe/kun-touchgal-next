'use client'

import { useState } from 'react'
import { Checkbox, CheckboxGroup } from '~/components/ui/Checkbox'
import { Snippet } from '~/components/ui/Snippet'
import { Switch } from '~/components/ui/Switch'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow
} from '~/components/ui/Table'
import { Chip } from '~/components/ui/Chip'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { useDisclosure } from '~/components/ui/useDisclosure'
import toast from 'react-hot-toast'
import { kunFetchDelete, kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { OIDC_CLIENT_SCOPES } from '~/constants/oidc'
import type { OidcClientScope } from '~/constants/oidc'
import type { AdminOidcClient, AdminOidcCredential } from '~/types/api/oidc'
import { KunButton } from '~/components/ui/Button'
import { KunSelect } from '~/components/ui/Select'
import type { KunSelectOption } from '~/components/ui/Select'
import type { KunApiBody } from '~/types/api/contract'

type AuthMethod = NonNullable<
  KunApiBody<'POST', '/admin/oidc'>['token_endpoint_auth_method']
>

const AUTH_METHODS: KunSelectOption<AuthMethod>[] = [
  { value: 'client_secret_basic', label: 'client_secret_basic（机密应用）' },
  { value: 'client_secret_post', label: 'client_secret_post（机密应用）' },
  { value: 'none', label: 'none（公开应用 / SPA，需 PKCE）' }
]

// 复选框组与库里的列都是 string[], 只留认识的那几种
const toScopes = (values: string[]): OidcClientScope[] =>
  OIDC_CLIENT_SCOPES.filter((scope) => values.includes(scope))

const emptyForm = {
  clientName: '',
  redirectUris: '',
  postLogoutUris: '',
  scopes: ['openid', 'profile', 'email'] as OidcClientScope[],
  authMethod: 'client_secret_basic' as AuthMethod,
  isFirstParty: false,
  disabled: false
}

// 已有的应用只看得到 client_id, 密钥只在创建与重置之后带着
type Credential = Pick<AdminOidcCredential, 'client_id'> &
  Partial<AdminOidcCredential>

interface Props {
  initialClients: AdminOidcClient[]
}

export const OidcClientContainer = ({ initialClients }: Props) => {
  const [clients, setClients] = useState<AdminOidcClient[]>(initialClients)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [credential, setCredential] = useState<Credential | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<AdminOidcClient | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [resetTarget, setResetTarget] = useState<AdminOidcClient | null>(null)
  const [resetting, setResetting] = useState(false)

  const formModal = useDisclosure()
  const credModal = useDisclosure()
  const deleteModal = useDisclosure()
  const resetModal = useDisclosure()

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm)
    formModal.onOpen()
  }

  const openEdit = (client: AdminOidcClient) => {
    setEditingId(client.id)
    setForm({
      clientName: client.client_name,
      redirectUris: client.redirect_uris.join('\n'),
      postLogoutUris: client.post_logout_redirect_uris.join('\n'),
      scopes: toScopes(client.scopes),
      // 库里的列是 string, 写入时由 schema 限定在这三种取值里
      authMethod: client.token_endpoint_auth_method as AuthMethod,
      isFirstParty: client.is_first_party,
      disabled: client.disabled
    })
    formModal.onOpen()
  }

  const showCredential = (cred: Credential) => {
    setCredential(cred)
    credModal.onOpen()
  }

  const parseLines = (text: string) =>
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)

  const handleSubmit = async () => {
    setSaving(true)
    const body: KunApiBody<'POST', '/admin/oidc'> = {
      client_name: form.clientName,
      redirect_uris: parseLines(form.redirectUris),
      post_logout_redirect_uris: parseLines(form.postLogoutUris),
      scopes: form.scopes,
      grant_types: form.scopes.includes('offline_access')
        ? ['authorization_code', 'refresh_token']
        : ['authorization_code'],
      token_endpoint_auth_method: form.authMethod,
      is_first_party: form.isFirstParty
    }
    try {
      if (editingId === null) {
        const res = await kunFetchPost('/admin/oidc', body)
        kunErrorHandler(res, (value) => {
          toast.success('创建成功')
          formModal.onClose()
          setClients((prev) => [
            value,
            ...prev.filter((item) => item.id !== value.id)
          ])
          showCredential({
            client_id: value.client_id,
            client_secret: value.client_secret
          })
        })
      } else {
        const res = await kunFetchPut('/admin/oidc', {
          ...body,
          id: editingId,
          disabled: form.disabled
        })
        kunErrorHandler(res, (value) => {
          toast.success('保存成功')
          formModal.onClose()
          setClients((prev) => [
            value,
            ...prev.filter((item) => item.id !== value.id)
          ])
        })
      }
    } catch (error) {
      errorReporter(error)
    } finally {
      setSaving(false)
    }
  }

  const openDelete = (client: AdminOidcClient) => {
    setDeleteTarget(client)
    deleteModal.onOpen()
  }

  const handleDelete = async () => {
    if (!deleteTarget) {
      return
    }
    setDeleting(true)
    try {
      const res = await kunFetchDelete('/admin/oidc', {
        id: deleteTarget.id
      })
      kunErrorHandler(res, () => {
        toast.success('已删除')
        setClients((prev) => prev.filter((item) => item.id !== deleteTarget.id))
        deleteModal.onClose()
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setDeleting(false)
    }
  }

  const openReset = (client: AdminOidcClient) => {
    setResetTarget(client)
    resetModal.onOpen()
  }

  const handleReset = async () => {
    if (!resetTarget) {
      return
    }
    setResetting(true)
    try {
      const res = await kunFetchPost('/admin/oidc/reset-secret', {
        id: resetTarget.id
      })
      kunErrorHandler(res, (value) => {
        toast.success('密钥已重置')
        resetModal.onClose()
        showCredential(value)
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">OIDC 应用管理</h1>
        <KunButton color="primary" onPress={openCreate}>
          新建应用
        </KunButton>
      </div>

      <Table aria-label="OIDC 应用列表">
        <TableHeader>
          <TableColumn>应用名</TableColumn>
          <TableColumn>Client ID</TableColumn>
          <TableColumn>回调地址</TableColumn>
          <TableColumn>Scope</TableColumn>
          <TableColumn>状态</TableColumn>
          <TableColumn>操作</TableColumn>
        </TableHeader>
        <TableBody
          emptyContent="暂无 OIDC 应用, 点击右上角「新建应用」接入第一个集成"
          items={clients}
        >
          {(client) => (
            <TableRow key={client.id}>
              <TableCell>{client.client_name}</TableCell>
              <TableCell>
                <span className="font-mono text-xs">{client.client_id}</span>
              </TableCell>
              <TableCell>
                <span className="text-xs text-default-600">
                  {client.redirect_uris.length} 个
                </span>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {client.scopes.map((scope) => (
                    <Chip key={scope} size="sm" variant="flat">
                      {scope}
                    </Chip>
                  ))}
                </div>
              </TableCell>
              <TableCell>
                <Chip
                  size="sm"
                  variant="flat"
                  color={client.disabled ? 'danger' : 'success'}
                >
                  {client.disabled ? '已禁用' : '启用中'}
                </Chip>
              </TableCell>
              <TableCell>
                <div className="flex gap-2">
                  <KunButton
                    size="sm"
                    variant="flat"
                    onPress={() =>
                      showCredential({ client_id: client.client_id })
                    }
                  >
                    凭据
                  </KunButton>
                  <KunButton
                    size="sm"
                    variant="flat"
                    color="warning"
                    onPress={() => openReset(client)}
                  >
                    重置密钥
                  </KunButton>
                  <KunButton
                    size="sm"
                    variant="flat"
                    onPress={() => openEdit(client)}
                  >
                    编辑
                  </KunButton>
                  <KunButton
                    size="sm"
                    variant="flat"
                    color="danger"
                    onPress={() => openDelete(client)}
                  >
                    删除
                  </KunButton>
                </div>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Modal
        isOpen={formModal.isOpen}
        onClose={formModal.onClose}
        size="2xl"
        scrollBehavior="inside"
      >
        <ModalContent>
          <ModalHeader>
            {editingId === null ? '新建 OIDC 应用' : '编辑 OIDC 应用'}
          </ModalHeader>
          <ModalBody className="gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="应用名称"
                placeholder="例如 TouchGal Forum"
                value={form.clientName}
                onValueChange={(value) =>
                  setForm((prev) => ({ ...prev, clientName: value }))
                }
                isRequired
              />
              <KunSelect
                label="客户端认证方式"
                options={AUTH_METHODS}
                value={form.authMethod}
                onValueChange={(authMethod) =>
                  setForm((prev) => ({ ...prev, authMethod }))
                }
              />
            </div>
            <Textarea
              label="回调地址 redirect_uris（每行一个）"
              placeholder="https://app.example.com/callback"
              value={form.redirectUris}
              onValueChange={(value) =>
                setForm((prev) => ({ ...prev, redirectUris: value }))
              }
              minRows={2}
            />
            <Textarea
              label="登出回调 post_logout_redirect_uris（每行一个，可选）"
              placeholder="https://app.example.com/logout"
              value={form.postLogoutUris}
              onValueChange={(value) =>
                setForm((prev) => ({ ...prev, postLogoutUris: value }))
              }
              minRows={1}
            />
            <CheckboxGroup
              label="允许的 Scope"
              orientation="horizontal"
              value={form.scopes}
              onValueChange={(value) =>
                setForm((prev) => ({ ...prev, scopes: toScopes(value) }))
              }
            >
              {OIDC_CLIENT_SCOPES.map((scope) => (
                <Checkbox
                  key={scope}
                  value={scope}
                  isDisabled={scope === 'openid'}
                >
                  {scope}
                </Checkbox>
              ))}
            </CheckboxGroup>
            <div className="flex flex-wrap gap-6 pt-1">
              <Switch
                isSelected={form.isFirstParty}
                onValueChange={(value) =>
                  setForm((prev) => ({ ...prev, isFirstParty: value }))
                }
              >
                可信第一方
              </Switch>
              {editingId !== null && (
                <Switch
                  isSelected={form.disabled}
                  onValueChange={(value) =>
                    setForm((prev) => ({ ...prev, disabled: value }))
                  }
                >
                  禁用
                </Switch>
              )}
            </div>
            <p className="text-xs leading-5 text-default-500">
              可信第一方应用登录后免同意授权；但该特性不适用于请求
              offline_access 的应用——OIDC 要求 offline_access
              必须经用户明确同意，此类应用仍会显示同意屏。
            </p>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={formModal.onClose}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={handleSubmit}
              isPending={saving}
            >
              保存
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal
        isOpen={deleteModal.isOpen}
        onClose={deleteModal.onClose}
        placement="center"
      >
        <ModalContent>
          <ModalHeader>删除 OIDC 应用</ModalHeader>
          <ModalBody>
            确定要删除应用「{deleteTarget?.client_name}」吗?
            删除后使用该应用的登录集成将立即失效, 该操作不可撤销
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={deleteModal.onClose}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              isPending={deleting}
              onPress={handleDelete}
            >
              确认删除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal
        isOpen={resetModal.isOpen}
        onClose={resetModal.onClose}
        placement="center"
      >
        <ModalContent>
          <ModalHeader>重置 Client Secret</ModalHeader>
          <ModalBody>
            确定要重置应用「{resetTarget?.client_name}」的密钥吗?
            旧密钥立即失效, 对方换上新密钥之前, 使用该应用的登录会失败。Client
            ID 与其余配置不变
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={resetModal.onClose}>
              取消
            </KunButton>
            <KunButton
              color="warning"
              isPending={resetting}
              onPress={handleReset}
            >
              确认重置
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={credModal.isOpen} onClose={credModal.onClose} size="xl">
        <ModalContent>
          <ModalHeader>应用凭据</ModalHeader>
          <ModalBody className="gap-4 pb-6">
            {credential && (
              <>
                <div className="space-y-1">
                  <p className="text-sm text-default-500">Client ID</p>
                  <Snippet symbol="" variant="flat" className="w-full">
                    {credential.client_id}
                  </Snippet>
                </div>
                {credential.client_secret ? (
                  <>
                    <div className="space-y-1">
                      <p className="text-sm text-default-500">Client Secret</p>
                      <Snippet symbol="" variant="flat" className="w-full">
                        {credential.client_secret}
                      </Snippet>
                    </div>
                    <p className="text-xs text-warning">
                      Client Secret
                      仅展示这一次，请立即保存；遗失后只能重置密钥。Issuer
                      为当前站点的 /oidc 路径。
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-default-600">
                    Client Secret
                    仅在创建或重置时展示一次，如已遗失请重置密钥。Issuer
                    为当前站点的 /oidc 路径。
                  </p>
                )}
              </>
            )}
          </ModalBody>
        </ModalContent>
      </Modal>
    </div>
  )
}
