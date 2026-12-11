import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import Image from 'next/image'
import { kunMoyuMoe } from '~/config/moyu-moe'

interface Props {
  title: string
  children: React.ReactNode
}

export const LoginContainer = ({ title, children }: Props) => {
  return (
    <div className="mx-auto flex w-full items-center justify-center px-4 py-8 sm:py-12">
      <Card className="w-full max-w-[420px] rounded-[22px] border border-default-200/60 bg-background shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
        <CardHeader className="flex flex-col items-center gap-3 px-6 pb-2 pt-8 sm:px-8">
          <div className="flex cursor-default items-center gap-2 text-sm font-medium text-default-500">
            <Image
              src="/logo.webp"
              priority={true}
              alt={kunMoyuMoe.titleShort}
              width={32}
              height={32}
            />
            <span>{kunMoyuMoe.titleShort}</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
        </CardHeader>
        <CardBody className="flex justify-center px-6 pb-8 pt-4 sm:px-8">
          {children}
        </CardBody>
      </Card>
    </div>
  )
}
