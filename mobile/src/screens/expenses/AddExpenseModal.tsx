import React, { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useFamily } from '../../context/FamilyContext';
import { useToast } from '../../context/ToastContext';
import { expensesService } from '../../api/expenses.service';
import { ExpenseForm, ExpenseFormValues } from '../../components/expenses/ExpenseForm';

interface AddExpenseModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AddExpenseModal: React.FC<AddExpenseModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const { activeMember } = useFamily();
  const toast = useToast();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (values: ExpenseFormValues) => {
    const targetMemberId = values.familyMemberId || activeMember?.memberId;
    if (!targetMemberId) {
      toast.showError('Vui lòng chọn thành viên.');
      return;
    }

    setLoading(true);
    try {
      await expensesService.createExpense({
        familyMemberId: targetMemberId,
        category: values.category,
        amount: values.amount,
        expenseDate: values.expenseDate,
        notes: values.notes,
        receiptUrl: values.receiptUrl,
      });

      toast.showSuccess('Đã lưu khoản chi phí y tế thành công!');
      onSuccess();
      onClose();
    } catch (e: any) {
      toast.showError(e?.response?.data?.message || 'Không thể ghi nhận chi phí.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalContainer}>
        <ExpenseForm
          onSubmit={handleSubmit}
          onBack={onClose}
          loading={loading}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: '#F0FDF4',
  },
});
