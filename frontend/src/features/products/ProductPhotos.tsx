import {
  ActionIcon,
  AspectRatio,
  Box,
  Button,
  Card,
  Group,
  Image,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Dropzone, type FileRejection } from '@mantine/dropzone';
import { useId } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconPhotoPlus, IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { productsPhotosCreate, usePhotosDelete } from '@/api/hisabsar';
import type { Option, Photo, Product, ProblemCode } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { ApiError } from '@/lib/api-client';

import { productSaved } from './api';
import { inShopOrder } from './variant-grid';

// Same limits as the server (backend/apps/catalog/photos.py); checked here too, so a wrong file is
// refused at once instead of after a slow upload.
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

interface ProductPhotosProps {
  product: Product;
  options: Option[];
  canEdit: boolean;
}

/** Photos of the whole product and of each colour (plan §12.7.4), with drop-to-upload. */
export function ProductPhotos({ product, options, canEdit }: ProductPhotosProps) {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState<Photo | null>(null);
  const colours = inShopOrder(
    product.variants.map((v) => v.colour),
    options.filter((o) => o.kind === 'colour'),
  );
  const groups = [
    { colour: '', label: t('products.allColours') },
    ...colours.map((c) => ({ colour: c, label: c })),
  ];
  const photoName = (photo: Photo) => photo.colour || product.name;

  return (
    <Stack gap="lg">
      {groups.map((group) => (
        <PhotoGroup
          key={group.colour}
          product={product}
          colour={group.colour}
          label={group.label}
          canEdit={canEdit}
          photoName={photoName}
          onDelete={setDeleting}
        />
      ))}
      {deleting && (
        <DeletePhotoDialog
          product={product}
          photo={deleting}
          name={photoName(deleting)}
          onClose={() => {
            setDeleting(null);
          }}
        />
      )}
    </Stack>
  );
}

interface PhotoGroupProps {
  product: Product;
  colour: string;
  label: string;
  canEdit: boolean;
  photoName: (photo: Photo) => string;
  onDelete: (photo: Photo) => void;
}

function PhotoGroup({ product, colour, label, canEdit, photoName, onDelete }: PhotoGroupProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<ProblemCode | 'network_error' | 'unknown' | null>(null);
  const photos = product.photos.filter((p) => p.colour === colour);
  const headingId = useId();

  // One at a time: a phone on shop Wi-Fi uploads better in sequence than all at once.
  const upload = async (files: File[]) => {
    setError(null);
    setUploading(true);
    let current = product;
    try {
      for (const file of files) {
        const photo = await productsPhotosCreate(current.id, { file, colour });
        current = { ...current, photos: [...current.photos, photo] };
        productSaved(queryClient, current);
      }
      notifications.show({ message: t('products.photoAdded'), withCloseButton: false });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setUploading(false);
    }
  };

  const rejected = (files: FileRejection[]) => {
    const tooBig = files.some((f) => f.errors.some((e) => e.code === 'file-too-large'));
    setError(tooBig ? 'image_too_large' : 'invalid_image');
  };

  return (
    <Card component="section" aria-labelledby={headingId}>
      <Title order={3} size="h4" mb="md" id={headingId}>
        {label}
      </Title>
      <Stack gap="md">
        {photos.length === 0 && !canEdit && <Text c={hs('text2')}>{t('products.noPhotos')}</Text>}
        {photos.length > 0 && (
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm">
            {photos.map((photo, i) => (
              <Box key={photo.id} pos="relative">
                {/* Clothes are photographed upright: 3:4 shows them without cropping. */}
                <AspectRatio ratio={3 / 4}>
                  <Image
                    src={photo.thumbUrl}
                    alt={`${t('products.photoOf', { name: photoName(photo) })} ${String(i + 1)}`}
                    radius="md"
                    fit="cover"
                    loading="lazy"
                  />
                </AspectRatio>
                {canEdit && (
                  <ActionIcon
                    variant="default"
                    pos="absolute"
                    top="0.5rem"
                    right="0.5rem"
                    aria-label={`${t('products.deletePhoto', { name: photoName(photo) })} ${String(i + 1)}`}
                    onClick={() => {
                      onDelete(photo);
                    }}
                  >
                    <IconTrash size={18} stroke={1.75} />
                  </ActionIcon>
                )}
              </Box>
            ))}
          </SimpleGrid>
        )}
        {canEdit && (
          <Dropzone
            onDrop={(files) => void upload(files)}
            onReject={rejected}
            accept={ACCEPT}
            maxSize={MAX_BYTES}
            loading={uploading}
            aria-label={`${t('products.tabPhotos')}: ${label}`}
          >
            <Group justify="center" gap="md" mih="6rem" style={{ pointerEvents: 'none' }}>
              <IconPhotoPlus size={32} stroke={1.75} color={hs('text2')} aria-hidden />
              <Text c={hs('text2')} ta="center" maw="24rem">
                {uploading ? t('products.uploading') : t('products.photosHelp')}
              </Text>
            </Group>
          </Dropzone>
        )}
        {error && <ErrorAlert>{t(`errors.${error}`)}</ErrorAlert>}
      </Stack>
    </Card>
  );
}

interface DeletePhotoDialogProps {
  product: Product;
  photo: Photo;
  name: string;
  onClose: () => void;
}

/** Deleting cannot be undone, so it asks first (plan §12.5 rule 6). */
function DeletePhotoDialog({ product, photo, name, onClose }: DeletePhotoDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const remove = usePhotosDelete();
  return (
    <Modal
      opened
      onClose={onClose}
      title={t('products.deletePhoto', { name })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Stack gap="md">
        <Image src={photo.thumbUrl} alt="" radius="md" h="10rem" fit="contain" />
        <Text>{t('products.deletePhotoConfirm')}</Text>
        {remove.error && <ErrorAlert>{t(`errors.${remove.error.code}`)}</ErrorAlert>}
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onClose} data-autofocus>
            {t('products.cancel')}
          </Button>
          <Button
            color="maroon.6"
            loading={remove.isPending}
            onClick={() => {
              remove.mutate(
                { photoId: photo.id },
                {
                  onSuccess: () => {
                    productSaved(queryClient, {
                      ...product,
                      photos: product.photos.filter((p) => p.id !== photo.id),
                    });
                    notifications.show({
                      message: t('products.photoDeleted'),
                      withCloseButton: false,
                    });
                    onClose();
                  },
                },
              );
            }}
          >
            {t('products.delete')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
