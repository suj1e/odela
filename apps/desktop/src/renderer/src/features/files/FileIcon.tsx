import { FileText, Folder } from 'lucide-react'
import { Icon } from '@iconify/react'
import { iconName, type VscodeIconsApi } from './file-icons'

interface FileIconProps {
  name: string
  directory?: boolean
  open?: boolean
  iconApi: VscodeIconsApi | null
}

export function FileIcon({
  name,
  directory = false,
  open = false,
  iconApi
}: FileIconProps): React.JSX.Element {
  if (!iconApi) {
    return directory ? <Folder className="size-4" /> : <FileText className="size-4" />
  }

  const icon = directory
    ? open
      ? iconApi.getIconForOpenFolder(name)
      : iconApi.getIconForFolder(name)
    : (iconApi.getIconForFile(name) ?? iconApi.DEFAULT_FILE)

  return <Icon icon={iconName(icon)} width={16} height={16} className="size-4" />
}
