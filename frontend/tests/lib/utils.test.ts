import { cn } from '@/lib/utils'
import { describe, it, expect } from 'vitest'

describe('cn utility', () => {
  it('merges class names correctly', () => {
    expect(cn('foo', 'bar')).toBe('foo bar')
  })

  it('handles conditional classes', () => {
    expect(cn('foo', true && 'bar', false && 'baz')).toBe('foo bar')
  })

  it('merges tailwind classes correctly', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4')
  })

  it('handles objects', () => {
    expect(cn({ 'foo': true, 'bar': false })).toBe('foo')
  })

  it('handles arrays', () => {
    expect(cn(['foo', 'bar'])).toBe('foo bar')
  })

  it('handles empty input', () => {
    expect(cn()).toBe('')
  })

  it('handles complex combinations', () => {
    expect(cn('base', true && 'conditional', { 'object': true }, ['array'])).toBe('base conditional object array')
  })
})