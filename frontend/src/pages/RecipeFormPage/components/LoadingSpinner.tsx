interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  colorClass?: string
  borderWidth?: 2 | 4
}

const sizeMap: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-8 h-8'
}

const borderWidthMap: Record<2 | 4, string> = {
  2: 'border-2',
  4: 'border-4'
}

const LoadingSpinner = ({ size = 'sm', colorClass = 'border-current', borderWidth = 2 }: LoadingSpinnerProps) => (
  <div className={`${sizeMap[size]} ${borderWidthMap[borderWidth]} ${colorClass} border-t-transparent rounded-full animate-spin`}></div>
)

export default LoadingSpinner
